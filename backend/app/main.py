import os
import tempfile
import threading
import time
import base64
from typing import Dict, List, Optional, Any
from datetime import datetime

import cv2  # type: ignore
import numpy as np
from fastapi import FastAPI, File, UploadFile, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from contextlib import asynccontextmanager
import pandas as pd  # type: ignore

# Import database functions
from .database import connect_to_mongo, close_mongo_connection, save_detection_result, get_detection_history, get_detection_statistics
from .rag_service import rag_service

# Load env
from dotenv import load_dotenv

load_dotenv()

try:
    from inference import InferencePipeline
    INFERENCE_AVAILABLE = True
    print("✅ Roboflow InferencePipeline loaded successfully")
except Exception as e:  # pragma: no cover
    print(f"❌ Failed to import Roboflow inference package: {e}")
    INFERENCE_AVAILABLE = False
    raise RuntimeError("Failed to import Roboflow inference package. Make sure 'inference' is installed.") from e

# Import PPE detector
try:
    from .ppe_detector import ppe_detector
    PPE_AVAILABLE = True
    print("✅ PPE detector loaded successfully")
except Exception as e:
    print(f"⚠️ PPE detector not available: {e}")
    PPE_AVAILABLE = False
    ppe_detector = None

try:
    # Optional: only used if visualization is enabled via env
    from inference.core.interfaces.stream.sinks import render_boxes  # type: ignore
except Exception:
    render_boxes = None  # type: ignore

ROBOFLOW_API_KEY = os.getenv("ROBOFLOW_API_KEY")
MODEL_ID = os.getenv("ROBOFLOW_MODEL_ID", "scratches-and-dents-detection-f6zsg/1")
CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.08"))
IOU_THRESHOLD = float(os.getenv("IOU_THRESHOLD", "0.5"))
# Only applicable when visualization is enabled
OPACITY = float(os.getenv("OPACITY", "0.75"))
ENABLE_VISUALIZATION = os.getenv("ENABLE_VISUALIZATION", "0").lower() in {"1", "true", "yes"}

if not ROBOFLOW_API_KEY:
    # Allow service to start, but fail requests until configured
    pass


class DetectionCounts(BaseModel):
    counts: Dict[str, int]
    frames_processed: int


class QualityCountsAccumulator:
    def __init__(
        self,
        target_classes: Optional[List[str]] = None,
        capture_frames: bool = False,
        min_confidence: Optional[float] = None,
        scale_x: float = 1.0,
        scale_y: float = 1.0,
    ) -> None:
        self._lock = threading.Lock()
        self.max_counts: Dict[str, int] = {}  # Maximum defects in any single frame
        self.total_counts: Dict[str, int] = {}  # Sum for calculating averages
        self.frame_counts: List[Dict[str, int]] = []  # Store counts for each frame
        self.frames_processed = 0
        self.target_classes = set(target_classes or [])
        self.capture_frames = capture_frames
        self.frames: List[Dict[str, Any]] = []
        self.min_confidence = min_confidence
        self.scale_x = scale_x
        self.scale_y = scale_y

    def __call__(self, prediction, frame):  # signature expected by InferencePipeline
        # prediction is usually a dict with key 'predictions' -> list of boxes
        try:
            preds = []
            if isinstance(prediction, dict):
                preds = prediction.get("predictions") or prediction.get("detections") or []
            elif hasattr(prediction, "predictions"):
                preds = getattr(prediction, "predictions")  # type: ignore

            with self._lock:
                frame_detections: List[Dict[str, Any]] = []
                frame_defect_counts: Dict[str, int] = {}
                
                for det in preds or []:
                    cls_name = (
                        det.get("class")
                        or det.get("class_name")
                        or det.get("label")
                        or "unknown"
                    )
                    if self.target_classes and cls_name not in self.target_classes:
                        continue
                    conf_val = (
                        det.get("confidence")
                        or det.get("score")
                        or det.get("detection_confidence")
                        or det.get("probability")
                    )
                    try:
                        conf_val = float(conf_val) if conf_val is not None else None
                    except Exception:
                        conf_val = None
                    if self.min_confidence is not None and isinstance(conf_val, (int, float)):
                        if float(conf_val) < float(self.min_confidence):
                            continue
                    
                    # Count defects in this frame
                    frame_defect_counts[cls_name] = frame_defect_counts.get(cls_name, 0) + 1
                    
                    if self.capture_frames:
                        # Scale bounding box coordinates back to original video dimensions
                        original_x = (det.get("x") or 0) * self.scale_x
                        original_y = (det.get("y") or 0) * self.scale_y
                        original_width = (det.get("width") or det.get("w") or 0) * self.scale_x
                        original_height = (det.get("height") or det.get("h") or 0) * self.scale_y
                        
                        frame_detections.append(
                            {
                                "class": cls_name,
                                "confidence": conf_val,
                                "bbox": {
                                    "x": original_x,
                                    "y": original_y,
                                    "width": original_width,
                                    "height": original_height,
                                },
                                "original_bbox": {  # Keep original for debugging
                                    "x": det.get("x"),
                                    "y": det.get("y"),
                                    "width": det.get("width") or det.get("w"),
                                    "height": det.get("height") or det.get("h"),
                                },
                                "scale_factors": {
                                    "scale_x": self.scale_x,
                                    "scale_y": self.scale_y,
                                }
                            }
                        )
                
                # Update statistics
                self.frame_counts.append(frame_defect_counts)
                for cls_name, count in frame_defect_counts.items():
                    # Track maximum defects in any single frame
                    self.max_counts[cls_name] = max(self.max_counts.get(cls_name, 0), count)
                    # Track total for average calculation
                    self.total_counts[cls_name] = self.total_counts.get(cls_name, 0) + count
                
                self.frames_processed += 1
                if self.capture_frames:
                    self.frames.append({"frame_index": self.frames_processed - 1, "detections": frame_detections})
        except Exception:
            # Do not break the pipeline on sink errors
            return

    @property
    def counts(self):
        """Return average counts for compatibility"""
        if self.frames_processed == 0:
            return {}
        return {cls_name: round(total / self.frames_processed) 
                for cls_name, total in self.total_counts.items()}

    @property
    def avg_counts(self):
        """Return average defects per frame"""
        if self.frames_processed == 0:
            return {}
        return {cls_name: round(total / self.frames_processed) 
                for cls_name, total in self.total_counts.items()}

class CountsAccumulator:
    def __init__(
        self,
        target_classes: Optional[List[str]] = None,
        capture_frames: bool = False,
        min_confidence: Optional[float] = None,
        scale_x: float = 1.0,
        scale_y: float = 1.0,
    ) -> None:
        self._lock = threading.Lock()
        self.counts: Dict[str, int] = {}
        self.frames_processed = 0
        self.target_classes = set(target_classes or [])
        self.capture_frames = capture_frames
        self.frames: List[Dict[str, Any]] = []
        self.min_confidence = min_confidence
        self.scale_x = scale_x
        self.scale_y = scale_y

    def __call__(self, prediction, frame):  # signature expected by InferencePipeline
        # prediction is usually a dict with key 'predictions' -> list of boxes
        try:
            preds = []
            if isinstance(prediction, dict):
                preds = prediction.get("predictions") or prediction.get("detections") or []
            elif hasattr(prediction, "predictions"):
                preds = getattr(prediction, "predictions")  # type: ignore

            with self._lock:
                frame_detections: List[Dict[str, Any]] = []
                for det in preds or []:
                    cls_name = (
                        det.get("class")
                        or det.get("class_name")
                        or det.get("label")
                        or "unknown"
                    )
                    if self.target_classes and cls_name not in self.target_classes:
                        continue
                    conf_val = (
                        det.get("confidence")
                        or det.get("score")
                        or det.get("detection_confidence")
                        or det.get("probability")
                    )
                    try:
                        conf_val = float(conf_val) if conf_val is not None else None
                    except Exception:
                        conf_val = None
                    if self.min_confidence is not None and isinstance(conf_val, (int, float)):
                        if float(conf_val) < float(self.min_confidence):
                            continue
                    self.counts[cls_name] = self.counts.get(cls_name, 0) + 1
                    if self.capture_frames:
                        # Scale bounding box coordinates back to original video dimensions
                        original_x = (det.get("x") or 0) * self.scale_x
                        original_y = (det.get("y") or 0) * self.scale_y
                        original_width = (det.get("width") or det.get("w") or 0) * self.scale_x
                        original_height = (det.get("height") or det.get("h") or 0) * self.scale_y
                        
                        frame_detections.append(
                            {
                                "class": cls_name,
                                "confidence": conf_val,
                                "bbox": {
                                    "x": original_x,
                                    "y": original_y,
                                    "width": original_width,
                                    "height": original_height,
                                },
                                "original_bbox": {  # Keep original for debugging
                                    "x": det.get("x"),
                                    "y": det.get("y"),
                                    "width": det.get("width") or det.get("w"),
                                    "height": det.get("height") or det.get("h"),
                                },
                                "scale_factors": {
                                    "scale_x": self.scale_x,
                                    "scale_y": self.scale_y,
                                }
                            }
                        )
                self.frames_processed += 1
                if self.capture_frames:
                    self.frames.append({"frame_index": self.frames_processed - 1, "detections": frame_detections})
        except Exception:
            # Do not break the pipeline on sink errors
            return


class AnnotatedVideoWriter:
    def __init__(self, output_path: str) -> None:
        # Use absolute path to avoid CWD ambiguity
        self.output_path = os.path.abspath(output_path)
        self.writer = None
        self.initialized = False
        # Candidate codecs for Windows
        self.codec_candidates = [
            ("mp4v", ".mp4"),
            ("avc1", ".mp4"),
            ("XVID", ".avi"),
            ("MJPG", ".avi"),
        ]
        self.frames_dir = None
        self.frame_index = 0

    def _ensure_writer(self, frame) -> None:
        if self.writer is None and not self.initialized:
            height, width = frame.shape[:2]
            base, ext = os.path.splitext(self.output_path)
            for fourcc_name, desired_ext in self.codec_candidates:
                fourcc = cv2.VideoWriter_fourcc(*fourcc_name)
                out_path = self.output_path if ext else base + desired_ext
                writer = cv2.VideoWriter(out_path, fourcc, 20.0, (width, height))
                if writer is not None and writer.isOpened():
                    self.writer = writer
                    # If we had no extension, set to chosen one
                    if not ext:
                        self.output_path = out_path
                    self.initialized = True
                    break
            # If we still don't have a writer, fall back to saving frames as images
            if self.writer is None:
                self.frames_dir = os.path.splitext(self.output_path)[0] + "_frames"
                os.makedirs(self.frames_dir, exist_ok=True)
                self.initialized = True

    def write(self, frame) -> None:
        self._ensure_writer(frame)
        if self.writer is not None and self.writer.isOpened():
            self.writer.write(frame)
        elif self.frames_dir is not None:
            # Save individual frames as JPEGs
            out_file = os.path.join(self.frames_dir, f"frame_{self.frame_index:06d}.jpg")
            try:
                cv2.imwrite(out_file, frame)
            except Exception:
                pass
            self.frame_index += 1

    def release(self) -> None:
        if self.writer is not None:
            self.writer.release()


# Lifespan context manager for startup/shutdown events
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("🚀 Starting Manufacturing Defect Detection API...")
    await connect_to_mongo()
    await rag_service.initialize_knowledge_base()
    yield
    # Shutdown
    print("🛑 Shutting down API...")
    await close_mongo_connection()

app = FastAPI(
    title="Manufacturing Defect Detection API", 
    version="1.0.0",
    lifespan=lifespan
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:3001"],  # React dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files to serve annotated videos
outputs_dir = os.path.join(os.path.dirname(__file__), "..", "..", "outputs")
os.makedirs(outputs_dir, exist_ok=True)
app.mount("/outputs", StaticFiles(directory=outputs_dir), name="outputs")


@app.get("/health")
async def health() -> JSONResponse:
    configured = bool(ROBOFLOW_API_KEY)
    
    # Check MongoDB connection
    mongodb_connected = False
    try:
        from .database import mongodb
        if mongodb.client:
            await mongodb.client.admin.command('ping')
            mongodb_connected = True
    except Exception as e:
        print(f"MongoDB health check failed: {e}")
    
    # Check RAG system
    rag_configured = bool(rag_service.openrouter_api_key and rag_service.qdrant_url)
    
    # Check PPE model
    ppe_loaded = False
    if PPE_AVAILABLE and ppe_detector:
        try:
            ppe_info = ppe_detector.get_model_info()
            ppe_loaded = ppe_info.get("loaded", False)
        except Exception:
            ppe_loaded = False
    
    return JSONResponse({
        "status": "ok", 
        "roboflow_configured": configured,
        "inference_available": INFERENCE_AVAILABLE,
        "mongodb_connected": mongodb_connected,
        "rag_system_configured": rag_configured,
        "ppe_model_loaded": ppe_loaded,
        "services": {
            "video_detection": configured and INFERENCE_AVAILABLE,
            "rag_chat": rag_configured,
            "data_storage": mongodb_connected,
            "ppe_detection": ppe_loaded
        }
    })

@app.get("/detection-history")
async def get_detection_history_endpoint(limit: int = 10):
    """Get recent detection results"""
    try:
        history = await get_detection_history(limit)
        return JSONResponse({
            "success": True,
            "count": len(history),
            "results": history
        })
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve history: {e}")

@app.get("/detection-statistics")
async def get_detection_statistics_endpoint():
    """Get overall detection statistics"""
    try:
        stats = await get_detection_statistics()
        return JSONResponse({
            "success": True,
            "statistics": stats
        })
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve statistics: {e}")

@app.get("/detection/{detection_id}")
async def get_detection_by_id_endpoint(detection_id: str):
    """Get specific detection result by ID"""
    try:
        from .database import get_detection_by_id
        result = await get_detection_by_id(detection_id)
        if result:
            return JSONResponse({
                "success": True,
                "result": result
            })
        else:
            raise HTTPException(status_code=404, detail="Detection result not found")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve detection: {e}")

@app.get("/test-mongodb")
async def test_mongodb_connection():
    """Test MongoDB connection and operations"""
    try:
        from .database import mongodb
        
        if mongodb.client is None:
            return JSONResponse({
                "success": False,
                "error": "MongoDB client not initialized"
            })
        
        # Test connection
        await mongodb.client.admin.command('ping')
        
        # Test database access
        collections = await mongodb.database.list_collection_names()
        
        # Test collection operations
        test_collection = mongodb.database.test_connection
        test_doc = {"test": True, "timestamp": datetime.utcnow()}
        result = await test_collection.insert_one(test_doc)
        
        # Clean up test document
        await test_collection.delete_one({"_id": result.inserted_id})
        
        return JSONResponse({
            "success": True,
            "message": "MongoDB connection successful",
            "database": mongodb.database.name,
            "collections": collections,
            "test_insert_id": str(result.inserted_id)
        })
        
    except Exception as e:
        return JSONResponse({
            "success": False,
            "error": str(e),
            "message": "MongoDB connection failed"
        })

@app.post("/rag-chat")
async def rag_chat(request: dict):
    """RAG-powered chat endpoint"""
    try:
        query = request.get("query", "").strip()
        if not query:
            raise HTTPException(status_code=400, detail="Query is required")
        
        # Process query through RAG pipeline
        response = await rag_service.chat(query)
        
        return JSONResponse({
            "success": True,
            "query": query,
            "response": response,
            "timestamp": datetime.utcnow().isoformat()
        })
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"RAG chat failed: {e}")

@app.post("/rag-store-knowledge")
async def store_knowledge(request: dict):
    """Store knowledge in RAG system"""
    try:
        text = request.get("text", "").strip()
        metadata = request.get("metadata", {})
        
        if not text:
            raise HTTPException(status_code=400, detail="Text is required")
        
        success = await rag_service.store_knowledge(text, metadata)
        
        return JSONResponse({
            "success": success,
            "message": "Knowledge stored successfully" if success else "Failed to store knowledge"
        })
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to store knowledge: {e}")

@app.get("/rag-status")
async def rag_status():
    """Get RAG system status"""
    try:
        return JSONResponse({
            "success": True,
            "status": "operational",
            "openrouter_configured": bool(rag_service.openrouter_api_key),
            "qdrant_configured": bool(rag_service.qdrant_url and rag_service.qdrant_api_key),
            "collection": rag_service.collection_name,
            "model": rag_service.model
        })
        
    except Exception as e:
        return JSONResponse({
            "success": False,
            "error": str(e)
        })


def _save_upload_to_temp(upload: UploadFile) -> str:
    suffix = os.path.splitext(upload.filename or "video.mp4")[1] or ".mp4"
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=suffix, prefix="upload_")
    os.close(tmp_fd)
    with open(tmp_path, "wb") as f:
        while True:
            chunk = upload.file.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    return tmp_path


def _validate_video_readable(path: str) -> None:
    cap = cv2.VideoCapture(path)
    try:
        if not cap.isOpened():
            raise ValueError("OpenCV cannot open the uploaded video.")
        # Try to read first frame
        ok, _ = cap.read()
        if not ok:
            raise ValueError("OpenCV failed reading frames from the uploaded video.")
    finally:
        cap.release()


def _optimize_video_for_speed(input_path: str, max_resolution: int = 640, frame_skip: int = 2) -> str:
    """
    Optimize video for faster processing by reducing resolution and frame rate
    """
    try:
        cap = cv2.VideoCapture(input_path)
        if not cap.isOpened():
            return input_path  # Return original if optimization fails
        
        # Get original video properties
        original_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        original_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        original_fps = cap.get(cv2.CAP_PROP_FPS)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        
        print(f"📹 Original video: {original_width}x{original_height} @ {original_fps:.1f}fps, {total_frames} frames")
        
        # Calculate new dimensions maintaining aspect ratio
        if max(original_width, original_height) <= max_resolution:
            cap.release()
            return input_path  # No need to optimize
            
        if original_width > original_height:
            new_width = max_resolution
            new_height = int((max_resolution * original_height) / original_width)
        else:
            new_height = max_resolution
            new_width = int((max_resolution * original_width) / original_height)
        
        # Ensure dimensions are even (required for some codecs)
        new_width = new_width - (new_width % 2)
        new_height = new_height - (new_height % 2)
        
        # Create optimized video path
        base, ext = os.path.splitext(input_path)
        optimized_path = f"{base}_optimized{ext}"
        
        # Setup video writer for optimized output
        fourcc = cv2.VideoWriter_fourcc(*'mp4v')
        new_fps = max(15, original_fps / frame_skip)  # Reduce FPS but keep minimum 15
        out = cv2.VideoWriter(optimized_path, fourcc, new_fps, (new_width, new_height))
        
        if not out.isOpened():
            cap.release()
            return input_path  # Return original if writer fails
        
        print(f"⚡ Optimizing to: {new_width}x{new_height} @ {new_fps:.1f}fps")
        
        frame_count = 0
        written_frames = 0
        
        while True:
            ret, frame = cap.read()
            if not ret:
                break
                
            # Skip frames for speed (process every Nth frame)
            if frame_count % frame_skip == 0:
                # Resize frame
                resized_frame = cv2.resize(frame, (new_width, new_height), interpolation=cv2.INTER_LINEAR)
                out.write(resized_frame)
                written_frames += 1
            
            frame_count += 1
            
            # Limit total frames for very long videos
            if written_frames >= 300:  # Max ~20 seconds at 15fps
                break
        
        cap.release()
        out.release()
        
        print(f"✅ Optimized video created: {written_frames} frames from {frame_count} original frames")
        return optimized_path
        
    except Exception as e:
        print(f"⚠️ Video optimization failed: {e}")
        if 'cap' in locals():
            cap.release()
        if 'out' in locals():
            out.release()
        return input_path  # Return original on any error


@app.post("/detect")
async def detect(
    video: UploadFile = File(...),
    detailed: bool = False,
    visualize: Optional[bool] = None,
    confidence: Optional[float] = None,
    iou: Optional[float] = None,
    max_frames: Optional[int] = None,
    save_annotated: Optional[bool] = None,
    output_path: Optional[str] = None,
    frame_skip: Optional[int] = None,  # Process every Nth frame for speed
    max_resolution: Optional[int] = None,  # Limit resolution for speed
):
    if not ROBOFLOW_API_KEY:
        raise HTTPException(status_code=500, detail="ROBOFLOW_API_KEY is not configured on the server.")

    temp_path: Optional[str] = None
    try:
        # Persist upload to disk
        temp_path = _save_upload_to_temp(video)
        _validate_video_readable(temp_path)

        # Classes of interest per user
        target_classes = [
            "Broken Glass",
            "dent",
            "dirt",
            "runs",
            "scratch",
            "water marks",
        ]

        # Performance optimizations
        effective_conf = confidence if confidence is not None else CONFIDENCE_THRESHOLD
        effective_iou = iou if iou is not None else IOU_THRESHOLD
        effective_frame_skip = frame_skip if frame_skip is not None else 3  # Process every 3rd frame by default for speed
        effective_max_resolution = max_resolution if max_resolution is not None else 640  # Limit to 640p for speed
        
        print(f"🚀 Starting optimized processing:")
        print(f"   📊 Confidence: {effective_conf}")
        print(f"   🎯 IOU: {effective_iou}")
        print(f"   ⏭️ Frame skip: {effective_frame_skip}")
        print(f"   📐 Max resolution: {effective_max_resolution}")

        # Get original video dimensions for coordinate scaling
        original_cap = cv2.VideoCapture(temp_path)
        original_width = int(original_cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        original_height = int(original_cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        original_cap.release()
        
        # Optimize video for faster processing
        optimized_path = _optimize_video_for_speed(temp_path, effective_max_resolution, effective_frame_skip)
        
        # Get optimized video dimensions for scaling calculations
        if optimized_path != temp_path:
            optimized_cap = cv2.VideoCapture(optimized_path)
            optimized_width = int(optimized_cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            optimized_height = int(optimized_cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            optimized_cap.release()
            
            # Calculate scaling factors
            scale_x = original_width / optimized_width
            scale_y = original_height / optimized_height
            print(f"📐 Scaling factors: X={scale_x:.2f}, Y={scale_y:.2f}")
        else:
            scale_x = scale_y = 1.0
            optimized_width = original_width
            optimized_height = original_height
        
        # Validate optimized video
        if optimized_path != temp_path:
            try:
                _validate_video_readable(optimized_path)
                print("✅ Optimized video validated successfully")
            except Exception as validation_error:
                print(f"⚠️ Optimized video validation failed: {validation_error}")
                print("🔄 Falling back to original video")
                optimized_path = temp_path
        
        accumulator = QualityCountsAccumulator(
            target_classes=target_classes,
            capture_frames=True,
            min_confidence=effective_conf,
            scale_x=scale_x,
            scale_y=scale_y,
        )
        
        print(f"🎬 Video file to process: {optimized_path}")
        print(f"📁 File exists: {os.path.exists(optimized_path)}")
        if os.path.exists(optimized_path):
            print(f"📊 File size: {os.path.getsize(optimized_path)} bytes")

        # Set env for API key and configure for speed
        os.environ["ROBOFLOW_API_KEY"] = ROBOFLOW_API_KEY
        # Fix the resize method error - try different values
        try:
            os.environ["ROBOFLOW_RESIZE_METHOD"] = "Fit (black edges)"
        except:
            try:
                os.environ["ROBOFLOW_RESIZE_METHOD"] = "Stretch to"
            except:
                pass  # Use default if both fail
        
        # Configure pipeline for maximum speed
        try:
            pipeline = InferencePipeline.init(
                model_id=MODEL_ID,
                video_reference=optimized_path,
                on_prediction=accumulator,
                confidence=effective_conf,
                iou_threshold=effective_iou,
            )

            print("⚡ Starting fast inference pipeline...")
            pipeline.start()
            pipeline.join()
            print("✅ Processing completed!")
            
        except Exception as pipeline_error:
            print(f"❌ Pipeline error: {pipeline_error}")
            # Try with original video if optimized fails
            if optimized_path != temp_path:
                print("🔄 Retrying with original video...")
                pipeline = InferencePipeline.init(
                    model_id=MODEL_ID,
                    video_reference=temp_path,
                    on_prediction=accumulator,
                    confidence=effective_conf,
                    iou_threshold=effective_iou,
                )
                pipeline.start()
                pipeline.join()
                print("✅ Processing completed with original video!")
            else:
                raise pipeline_error

        # Clean up optimized video if it was created
        if optimized_path != temp_path and os.path.exists(optimized_path):
            try:
                os.remove(optimized_path)
                print("🧹 Cleaned up optimized video file")
            except Exception:
                pass

        # Return detection data for frontend overlay
        frames = accumulator.frames
        if isinstance(max_frames, int) and max_frames >= 0:
            frames = frames[:max_frames]
            
        processing_info = {
            "original_frames": accumulator.frames_processed,
            "returned_frames": len(frames),
            "optimization_used": optimized_path != temp_path,
            "frame_skip": effective_frame_skip,
            "max_resolution": effective_max_resolution,
            "confidence": effective_conf,
            "iou": effective_iou,
            "original_dimensions": {
                "width": original_width,
                "height": original_height
            },
            "processed_dimensions": {
                "width": optimized_width,
                "height": optimized_height
            },
            "scale_factors": {
                "scale_x": scale_x,
                "scale_y": scale_y
            }
        }
        
        # Save detection results to MongoDB
        try:
            detection_id = await save_detection_result(
                video_filename=video.filename or "unknown.mp4",
                video_size=video.size or 0,
                detection_counts=accumulator.counts,
                frames_processed=accumulator.frames_processed,
                frames_data=frames,
                processing_info=processing_info
            )
            print(f"💾 Detection results saved to MongoDB with ID: {detection_id}")
        except Exception as db_error:
            print(f"⚠️ Failed to save to MongoDB: {db_error}")
            # Continue without failing the request
            
        # Calculate quality metrics with proper rounding
        total_defects_sum = sum(accumulator.total_counts.values())
        avg_defects_per_frame = total_defects_sum / accumulator.frames_processed if accumulator.frames_processed > 0 else 0
        max_defects_in_frame = sum(accumulator.max_counts.values())
        
        # Round all counts to whole numbers for clean display
        rounded_avg_counts = {k: round(v) for k, v in accumulator.avg_counts.items()}
        rounded_max_counts = {k: round(v) for k, v in accumulator.max_counts.items()}
        
        return JSONResponse({
            "counts": rounded_avg_counts,  # Average defects per frame (rounded)
            "max_counts": rounded_max_counts,  # Peak defects in any single frame (rounded)
            "total_defects": round(total_defects_sum),  # Total across all frames (rounded)
            "avg_defects_per_frame": round(avg_defects_per_frame),
            "max_defects_in_frame": round(max_defects_in_frame),
            "frames_processed": accumulator.frames_processed,
            "frames": frames,
            "success": True,
            "quality_metrics": {
                "defect_density": round(avg_defects_per_frame),
                "peak_defects": round(max_defects_in_frame),
                "consistency": "High" if max_defects_in_frame <= avg_defects_per_frame * 2 else "Variable",
                "frames_with_defects": len([f for f in accumulator.frame_counts if sum(f.values()) > 0])
            },
            "processing_info": processing_info,
            "database_saved": detection_id is not None if 'detection_id' in locals() else False
        })

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"❌ Full error details: {error_details}")
        raise HTTPException(status_code=500, detail=f"Processing failed: {str(e)}")
    finally:
        try:
            if temp_path and os.path.exists(temp_path):
                os.remove(temp_path)
            # Also clean up optimized file if it exists
            if 'optimized_path' in locals() and optimized_path != temp_path and os.path.exists(optimized_path):
                os.remove(optimized_path)
        except Exception:
            pass


# PPE Detection Endpoints
@app.post("/detect-ppe")
async def detect_ppe_video(
    video: UploadFile = File(...),
    confidence: Optional[float] = None,
    save_annotated: Optional[bool] = None,
    output_path: Optional[str] = None,
    frame_skip: Optional[int] = None,
    max_resolution: Optional[int] = None,
    max_frames: Optional[int] = None,
):
    """Detect PPE in uploaded video and return annotated video with detection results"""
    if not PPE_AVAILABLE or not ppe_detector:
        raise HTTPException(status_code=500, detail="PPE detection not available. Please ensure PPE model is installed.")
    
    ppe_info = ppe_detector.get_model_info()
    if not ppe_info.get("loaded", False):
        raise HTTPException(status_code=500, detail="PPE model not loaded. Please ensure best.pt is in models/ directory.")

    temp_path: Optional[str] = None
    try:
        # Save upload to temp file
        temp_path = _save_upload_to_temp(video)
        _validate_video_readable(temp_path)

        # Set processing parameters with performance optimizations
        effective_conf = confidence if confidence is not None else 0.5
        effective_frame_skip = frame_skip if frame_skip is not None else 3  # Skip more frames for speed
        effective_max_resolution = max_resolution if max_resolution is not None else 640  # Lower resolution for speed
        effective_max_frames = max_frames if max_frames is not None else 600  # Limit to ~20 seconds at 30fps
        save_annotated_bool = str(save_annotated).lower() in {"true", "1", "yes"} if save_annotated is not None else True

        print(f"🚀 PPE Detection with optimizations:")
        print(f"   📊 Confidence: {effective_conf}")
        print(f"   ⏭️ Frame skip: {effective_frame_skip}")
        print(f"   📐 Max resolution: {effective_max_resolution}")
        print(f"   🎬 Max frames: {effective_max_frames}")

        # Always save into the server-mounted outputs directory so it is publicly served
        timestamp = int(time.time())
        base_filename = f"ppe_annotated_{timestamp}"
        
        # Start with .mp4 for best browser compatibility
        safe_filename = f"{base_filename}.mp4"
        absolute_output_path = os.path.join(outputs_dir, safe_filename)
        os.makedirs(outputs_dir, exist_ok=True)

        # Process video with performance optimizations
        result = ppe_detector.detect_video(
            temp_path, 
            absolute_output_path, 
            effective_conf,
            frame_skip=effective_frame_skip,
            max_resolution=effective_max_resolution,
            max_frames=effective_max_frames
        )
        if "error" in result:
            raise HTTPException(status_code=500, detail=result["error"])
        
        # Update the filename if the detector changed the extension for codec compatibility
        actual_output_path = result.get("output_path", absolute_output_path)
        if actual_output_path != absolute_output_path:
            safe_filename = os.path.basename(actual_output_path)
            print(f"📹 Video saved with different extension: {safe_filename}")

        # Save to database
        try:
            from .database import save_ppe_detection_result
            detection_id = await save_ppe_detection_result(
                video_filename=video.filename or "unknown.mp4",
                video_size=video.size or 0,
                ppe_counts=result["counts"],
                total_detections=result["total_detections"],
                frames_processed=result.get("frames_processed", 0),
                video_info=result["video_info"],
                processing_info={
                    "confidence_threshold": effective_conf,
                    "frame_skip": effective_frame_skip,
                    "max_resolution": effective_max_resolution,
                    "max_frames": effective_max_frames,
                    "frames_written": result.get("frames_written", 0),
                    "processing_time": result.get("processing_time", 0),
                    "annotated_video_saved": save_annotated_bool,
                    "output_path": actual_output_path if save_annotated_bool else None
                }
            )
            print(f"💾 PPE video detection results saved to MongoDB with ID: {detection_id}")
        except Exception as db_error:
            print(f"⚠️ Failed to save PPE video detection to MongoDB: {db_error}")

        annotated_url = f"/outputs/{safe_filename}" if save_annotated_bool else None
        return JSONResponse({
            "success": True,
            "counts": result["counts"],
            "total_detections": result["total_detections"],
            "frames_processed": result.get("frames_processed", 0),
            "frames_written": result.get("frames_written", 0),
            "processing_time": result.get("processing_time", 0),
            "annotated_video": annotated_url,
            "video_info": result["video_info"],
            "performance_info": {
                "frame_skip": effective_frame_skip,
                "max_resolution": effective_max_resolution,
                "max_frames": effective_max_frames,
                "optimizations_applied": True
            },
            "database_saved": detection_id is not None if 'detection_id' in locals() else False
        })

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"❌ PPE Detection Error: {error_details}")
        raise HTTPException(status_code=500, detail=f"PPE detection failed: {e}")
    finally:
        try:
            if temp_path and os.path.exists(temp_path):
                os.remove(temp_path)
        except Exception:
            pass


@app.post("/detect-ppe-image")
async def detect_ppe_image(
    image: UploadFile = File(...),
    confidence: Optional[float] = None,
):
    """Detect PPE in uploaded image and return detection results with base64 encoded annotated image"""
    if not PPE_AVAILABLE or not ppe_detector:
        raise HTTPException(status_code=500, detail="PPE detection not available. Please ensure PPE model is installed.")
    
    ppe_info = ppe_detector.get_model_info()
    if not ppe_info.get("loaded", False):
        raise HTTPException(status_code=500, detail="PPE model not loaded. Please ensure best.pt is in models/ directory.")

    try:
        # Read image
        image_data = await image.read()
        nparr = np.frombuffer(image_data, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img is None:
            raise HTTPException(status_code=400, detail="Invalid image format")

        # Detect PPE
        effective_conf = confidence if confidence is not None else 0.5
        result = ppe_detector.detect_image(img, effective_conf)
        if "error" in result:
            raise HTTPException(status_code=500, detail=result["error"])

        # Create annotated image
        if result["detections"]:
            annotated_img = ppe_detector._draw_boxes(img, result["detections"])
        else:
            annotated_img = img

        # Convert to base64
        _, buffer = cv2.imencode('.jpg', annotated_img)
        img_base64 = base64.b64encode(buffer).decode('utf-8')

        # Calculate safety metrics
        person_count = result["counts"].get("person", 0)
        helmet_count = result["counts"].get("helmet", 0)
        vest_count = result["counts"].get("vest", 0)
        
        # Calculate safety score and compliance
        if person_count > 0:
            safety_score = ((helmet_count + vest_count) / (person_count * 2)) * 100
            compliance_status = "Compliant" if safety_score >= 80 else "Non-Compliant"
        else:
            safety_score = 100.0  # No people detected = compliant
            compliance_status = "No Personnel Detected"

        # Save to database
        try:
            from .database import save_ppe_image_detection_result
            detection_id = await save_ppe_image_detection_result(
                image_data=img_base64,
                detections=result["detections"],
                safety_score=safety_score,
                compliance_status=compliance_status,
                processing_info={
                    "confidence_threshold": effective_conf,
                    "image_filename": image.filename or "unknown.jpg",
                    "image_size": len(image_data),
                    "detection_counts": result["counts"]
                }
            )
            print(f"💾 PPE image detection results saved to MongoDB with ID: {detection_id}")
        except Exception as db_error:
            print(f"⚠️ Failed to save PPE detection to MongoDB: {db_error}")

        return JSONResponse({
            "success": True,
            "detections": result["detections"],
            "counts": result["counts"],
            "total_detections": result["total_detections"],
            "safety_score": safety_score,
            "compliance_status": compliance_status,
            "annotated_image": f"data:image/jpeg;base64,{img_base64}",
            "database_saved": detection_id is not None if 'detection_id' in locals() else False
        })

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Image processing failed: {e}")


@app.get("/detect-ppe-stream")
async def detect_ppe_stream_info():
    """Get information about PPE streaming capabilities"""
    if not PPE_AVAILABLE or not ppe_detector:
        return JSONResponse({
            "available": False,
            "error": "PPE detection not available"
        })
    
    ppe_info = ppe_detector.get_model_info()
    return JSONResponse({
        "available": ppe_info.get("loaded", False),
        "model_info": ppe_info,
        "endpoints": {
            "websocket": "/ws/ppe-stream",
            "description": "WebSocket endpoint for live PPE detection"
        }
    })


@app.websocket("/ws/ppe-stream")
async def websocket_ppe_stream(websocket: WebSocket):
    """WebSocket endpoint for live PPE detection from webcam/stream"""
    if not PPE_AVAILABLE or not ppe_detector:
        await websocket.close(code=1008, reason="PPE detection not available")
        return
    
    ppe_info = ppe_detector.get_model_info()
    if not ppe_info.get("loaded", False):
        await websocket.close(code=1008, reason="PPE model not loaded")
        return

    await websocket.accept()
    try:
        while True:
            # Receive base64 encoded image
            data = await websocket.receive_text()
            
            # Decode image
            try:
                # Remove data URL prefix if present
                if data.startswith('data:image'):
                    data = data.split(',')[1]
                image_data = base64.b64decode(data)
                nparr = np.frombuffer(image_data, np.uint8)
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
                if img is None:
                    await websocket.send_json({"error": "Invalid image data"})
                    continue

                # Detect PPE
                annotated_img, result = ppe_detector.detect_stream(img, confidence=0.5)

                # Encode result image
                _, buffer = cv2.imencode('.jpg', annotated_img)
                result_img_base64 = base64.b64encode(buffer).decode('utf-8')

                # Send result
                await websocket.send_json({
                    "success": True,
                    "detections": result.get("detections", []),
                    "counts": result.get("counts", {}),
                    "annotated_image": f"data:image/jpeg;base64,{result_img_base64}"
                })

            except Exception as e:
                await websocket.send_json({"error": f"Processing failed: {str(e)}"})

    except WebSocketDisconnect:
        print("PPE stream client disconnected")
    except Exception as e:
        print(f"PPE stream error: {e}")
        await websocket.close()


@app.get("/ppe-model-info")
async def get_ppe_model_info():
    """Get detailed information about the loaded PPE model"""
    if not PPE_AVAILABLE or not ppe_detector:
        return JSONResponse({
            "available": False,
            "error": "PPE detection not available"
        })
    
    return JSONResponse(ppe_detector.get_model_info())



# -------- Price Insights (Forecasting) --------
class PriceRunRequest(BaseModel):
    forecast_horizon: int = 18
    safety_stock: float = 0.12
    use_prophet_for_price: bool = True
    demand_model: str = "Blend"  # XGBoost | Prophet | Blend
    blend_alpha: float = 0.6
    use_multivariate: bool = False  # New option for multi-variate forecasting

class MultiVariateRequest(BaseModel):
    forecast_horizon: int = 18
    model_type: str = "xgboost"  # xgboost | random_forest
    safety_stock: float = 0.12


@app.post("/price/run")
async def price_run(req: PriceRunRequest) -> JSONResponse:
    try:
        # Lazy import helper module if available; fallback to inline simple generator
        try:
            from app.price_insights import (
                ensure_data_available,
                load_data,
                run_price_forecast,
                run_demand_forecast,
                build_recommendations,
            )
        except Exception:
            return JSONResponse({"error": "price_insights module missing"}, status_code=500)

        outputs_dir_local = outputs_dir
        os.makedirs(outputs_dir_local, exist_ok=True)

        # load or generate data
        data_path = os.path.join(os.path.dirname(__file__), "..", "..", "price_data", "synthetic_vehicles.csv")
        os.makedirs(os.path.dirname(data_path), exist_ok=True)
        ensure_data_available(data_path)
        df = load_data(data_path)

        # price forecast
        price_result = run_price_forecast(df, req.forecast_horizon, req.use_prophet_for_price, outputs_dir_local)

        # demand forecast
        demand_result = run_demand_forecast(df, req.forecast_horizon, req.demand_model, req.blend_alpha, outputs_dir_local)

        # recommendations
        rec_df = build_recommendations(demand_result["forecast"], demand_result["meta"].get("train_last_value", 0), req.safety_stock)
        rec_csv = os.path.join(outputs_dir_local, "recommendations.csv")
        try:
            rec_df.to_csv(rec_csv, index=False)
        except Exception:
            pass

        # trim arrays for lighter payload and ensure JSON-serializable dates
        preview_rows = 60
        # Use the preview data from price_result which includes MA calculations
        df_preview = price_result.get('preview', df).tail(preview_rows).copy()
        if 'ds' in df_preview.columns:
            try:
                df_preview['ds'] = pd.to_datetime(df_preview['ds']).dt.strftime('%Y-%m-%d')
            except Exception:
                df_preview['ds'] = df_preview['ds'].astype(str)

        demand_prev = demand_result["forecast"].tail(preview_rows).copy()
        if 'ds' in demand_prev.columns:
            try:
                demand_prev['ds'] = pd.to_datetime(demand_prev['ds']).dt.strftime('%Y-%m-%d')
            except Exception:
                demand_prev['ds'] = demand_prev['ds'].astype(str)

        rec_out = rec_df.head(preview_rows).copy()
        if 'ds' in rec_out.columns:
            try:
                rec_out['ds'] = pd.to_datetime(rec_out['ds']).dt.strftime('%Y-%m-%d')
            except Exception:
                rec_out['ds'] = rec_out['ds'].astype(str)

        warnings = []
        warnings.extend(price_result.get('warnings', []))
        warnings.extend(demand_result.get('warnings', []))

        # Save to database
        try:
            from .database import save_price_insights_result
            
            # Prepare data for database storage
            price_forecast_data = df_preview.to_dict(orient="records")
            demand_forecast_data = demand_prev.to_dict(orient="records")
            recommendations_data = rec_out.to_dict(orient="records")
            
            model_config = {
                "forecast_horizon": req.forecast_horizon,
                "use_prophet_for_price": req.use_prophet_for_price,
                "demand_model": req.demand_model,
                "blend_alpha": req.blend_alpha,
                "price_model_used": "Prophet" if price_result.get("used_prophet", False) else "Linear Regression"
            }
            
            processing_info = {
                "data_source": data_path,
                "preview_rows": preview_rows,
                "warnings": warnings,
                "demand_meta": demand_result["meta"]
            }
            
            detection_id = await save_price_insights_result(
                forecast_horizon=req.forecast_horizon,
                safety_stock=req.safety_stock,
                model_config=model_config,
                price_forecast=price_forecast_data,
                demand_forecast=demand_forecast_data,
                recommendations=recommendations_data,
                processing_info=processing_info
            )
            print(f"💾 Price insights results saved to MongoDB with ID: {detection_id}")
        except Exception as db_error:
            print(f"⚠️ Failed to save Price insights to MongoDB: {db_error}")

        return JSONResponse({
            "data_preview": df_preview.to_dict(orient="records"),
            "price": {"html": price_result.get("html"), "used_prophet": price_result.get("used_prophet", False)},
            "demand": {
                "forecast": demand_prev.to_dict(orient="records"),
                "meta": demand_result["meta"],
                "html": demand_result.get("html")
            },
            "recommendations": {
                "table": rec_out.to_dict(orient="records"),
                "csv": "/outputs/" + os.path.basename(rec_csv)
            },
            "warnings": warnings,
            "database_saved": detection_id is not None if 'detection_id' in locals() else False
        })
    except Exception as e:
        # Do not 500 for user flows; return graceful error
        return JSONResponse({"error": f"Price run failed: {e}", "warnings": [str(e)]}, status_code=200)


@app.post("/price/multivariate")
def multivariate_forecast(req: MultiVariateRequest) -> JSONResponse:
    """Run multi-variate forecasting for demand, price, inventory, lead time, and seasonality"""
    try:
        # Lazy import multivariate module with fallback
        try:
            from app.multivariate_forecasting import run_multivariate_forecast
            use_advanced = True
        except Exception as e:
            print(f"Advanced multivariate module failed, using simple fallback: {e}")
            try:
                from app.simple_multivariate import run_simple_multivariate_forecast
                use_advanced = False
            except Exception as e2:
                return JSONResponse({"error": f"Both multivariate modules failed: {str(e2)}"}, status_code=500)

        outputs_dir_local = outputs_dir
        os.makedirs(outputs_dir_local, exist_ok=True)

        # Set up data path for multi-variate data
        data_path = os.path.join(os.path.dirname(__file__), "..", "..", "price_data", "multivariate_data.csv")
        os.makedirs(os.path.dirname(data_path), exist_ok=True)

        # Run multi-variate forecasting with error handling
        try:
            if use_advanced:
                result = run_multivariate_forecast(
                    csv_path=data_path,
                    horizon=req.forecast_horizon,
                    model_type=req.model_type,
                    outputs_dir=outputs_dir_local
                )
            else:
                result = run_simple_multivariate_forecast(
                    csv_path=data_path,
                    horizon=req.forecast_horizon,
                    outputs_dir=outputs_dir_local
                )
        except Exception as e:
            return JSONResponse({"error": f"Multi-variate forecasting execution failed: {str(e)}"}, status_code=500)

        if not result.get('success', False):
            error_msg = result.get('error', 'Multi-variate forecasting failed')
            return JSONResponse({"error": error_msg}, status_code=500)

        # Build enhanced recommendations using multi-variate forecasts
        try:
            forecasts_df = pd.DataFrame(result.get('forecasts', []))
            
            if not forecasts_df.empty and 'demand' in forecasts_df.columns:
                # Use multi-variate demand forecasts for recommendations
                historical_data = result.get('historical_data', [])
                last_actual = historical_data[-1]['demand'] if historical_data else 3000
                
                # Enhanced recommendations with multi-variate insights
                rec_df = build_enhanced_recommendations(
                    forecasts_df, 
                    last_actual, 
                    req.safety_stock,
                    historical_data
                )
                
                rec_csv = os.path.join(outputs_dir_local, "multivariate_recommendations.csv")
                try:
                    rec_df.to_csv(rec_csv, index=False)
                    rec_csv_path = f"/outputs/{os.path.basename(rec_csv)}"
                except Exception:
                    rec_csv_path = None
            else:
                rec_df = pd.DataFrame()
                rec_csv_path = None

            # Format response data
            preview_rows = 24
            historical_preview = result.get('historical_data', [])[-preview_rows:]
            forecast_preview = result.get('forecasts', [])[:preview_rows]
            rec_preview = rec_df.head(preview_rows).to_dict(orient='records') if not rec_df.empty else []

            return JSONResponse({
                "success": True,
                "model_type": "multivariate_advanced" if use_advanced else "multivariate_simple",
                "historical_data": historical_preview,
                "forecasts": {
                    "demand": forecast_preview,
                    "all_variables": result.get('forecasts', [])
                },
                "recommendations": {
                    "table": rec_preview,
                    "csv": rec_csv_path
                },
                "metrics": result.get('metrics', {}),
                "model_info": result.get('model_info', {}),
                "visualizations": result.get('visualizations', {}),
                "variables_forecasted": ["demand", "price", "inventory_level", "lead_time", "seasonality_factor"]
            })
        except Exception as e:
            return JSONResponse({"error": f"Response formatting failed: {str(e)}"}, status_code=500)

    except Exception as e:
        return JSONResponse({"error": f"Multi-variate forecasting failed: {str(e)}"}, status_code=500)


@app.get("/price/multivariate/test")
def test_multivariate() -> JSONResponse:
    """Test multivariate forecasting availability"""
    try:
        # Try advanced module first
        try:
            from app.multivariate_forecasting import MultiVariateForecaster
            forecaster = MultiVariateForecaster()
            test_data = forecaster._generate_synthetic_multivariate_data(12)
            module_type = "advanced"
        except Exception:
            # Fall back to simple module
            from app.simple_multivariate import generate_simple_multivariate_data
            test_data = generate_simple_multivariate_data(12)
            module_type = "simple"
        
        return JSONResponse({
            "success": True,
            "message": f"Multi-variate forecasting is available ({module_type} module)",
            "sample_data_shape": list(test_data.shape),
            "variables": test_data.columns.tolist(),
            "module_type": module_type
        })
    except Exception as e:
        return JSONResponse({
            "success": False,
            "error": str(e),
            "message": "Multi-variate forecasting is not available"
        }, status_code=500)


def build_enhanced_recommendations(
    forecasts_df: pd.DataFrame, 
    last_actual: int, 
    safety_stock_rate: float,
    historical_data: List[Dict]
) -> pd.DataFrame:
    """Build enhanced recommendations using multi-variate forecasts"""
    
    df = forecasts_df.copy()
    
    if 'demand' not in df.columns:
        return pd.DataFrame()
    
    # Base recommendations with safety stock
    df['recommended_production'] = (df['demand'] * (1.0 + safety_stock_rate)).round().astype(int)
    df['last_actual'] = int(last_actual)
    df['production_rate'] = int(last_actual)
    
    # Enhanced status determination using multi-variate insights
    def enhanced_status(row):
        base_recommendation = row['recommended_production']
        current_rate = row['production_rate']
        
        # Adjust based on lead time if available
        lead_time_factor = 1.0
        if 'lead_time' in row and pd.notna(row['lead_time']):
            # Higher lead times require more buffer
            avg_lead_time = 15  # Baseline
            lead_time_factor = 1 + (row['lead_time'] - avg_lead_time) / avg_lead_time * 0.1
        
        # Adjust based on seasonality if available
        seasonality_factor = 1.0
        if 'seasonality_factor' in row and pd.notna(row['seasonality_factor']):
            seasonality_factor = row['seasonality_factor']
        
        # Adjust based on price trends if available
        price_factor = 1.0
        if 'price' in row and pd.notna(row['price']) and historical_data:
            recent_prices = [h.get('price', 0) for h in historical_data[-3:]]
            if recent_prices and all(p > 0 for p in recent_prices):
                avg_recent_price = sum(recent_prices) / len(recent_prices)
                if row['price'] > avg_recent_price * 1.1:  # Price increasing significantly
                    price_factor = 0.95  # Reduce production slightly due to higher costs
                elif row['price'] < avg_recent_price * 0.9:  # Price decreasing
                    price_factor = 1.05  # Increase production due to lower costs
        
        # Combined adjustment
        adjusted_recommendation = base_recommendation * lead_time_factor * seasonality_factor * price_factor
        
        if adjusted_recommendation > current_rate * 1.05:
            return 'Increase'
        elif adjusted_recommendation < current_rate * 0.95:
            return 'Reduce'
        else:
            return 'Maintain'
    
    df['status'] = df.apply(enhanced_status, axis=1)
    
    # Add confidence scores based on multi-variate consistency
    def calculate_confidence(row):
        confidence = 0.8  # Base confidence
        
        # Higher confidence if multiple variables align
        if 'seasonality_factor' in row and pd.notna(row['seasonality_factor']):
            if 0.9 <= row['seasonality_factor'] <= 1.1:  # Stable seasonality
                confidence += 0.1
        
        if 'lead_time' in row and pd.notna(row['lead_time']):
            if 10 <= row['lead_time'] <= 20:  # Normal lead time range
                confidence += 0.05
        
        return min(confidence, 1.0)
    
    df['confidence'] = df.apply(calculate_confidence, axis=1)
    
    return df

@app.get("/test-database-integrations")
async def test_database_integrations():
    """Test endpoint to verify all database integrations are working"""
    try:
        from .database import (
            save_detection_result, 
            save_ppe_detection_result, 
            save_ppe_image_detection_result, 
            save_price_insights_result
        )
        
        results = {
            "defect_detection": "✅ Available",
            "ppe_video_detection": "✅ Available", 
            "ppe_image_detection": "✅ Available",
            "price_insights": "✅ Available",
            "mongodb_connected": False
        }
        
        # Test MongoDB connection
        try:
            from .database import mongodb
            if mongodb.client:
                await mongodb.client.admin.command('ping')
                results["mongodb_connected"] = True
        except Exception as e:
            results["mongodb_error"] = str(e)
        
        return JSONResponse({
            "success": True,
            "message": "All database integration functions are available",
            "integrations": results,
            "collections": {
                "defect_detection": "detection_results",
                "ppe_video": "ppe_detection_results", 
                "ppe_image": "ppe_image_detection_results",
                "price_insights": "price_insights_results"
            }
        })
        
    except Exception as e:
        return JSONResponse({
            "success": False,
            "error": str(e)
        }, status_code=500)

@app.get("/ppe-detection-history")
async def get_ppe_detection_history(limit: int = 10):
    """Get recent PPE detection results"""
    try:
        from .database import mongodb
        if mongodb.database is None:
            raise HTTPException(status_code=500, detail="Database not connected")
        
        # Get PPE video detection results
        ppe_video_collection = mongodb.database.ppe_detection_results
        ppe_video_results = await ppe_video_collection.find({}).sort("timestamp", -1).limit(limit).to_list(length=limit)
        
        # Get PPE image detection results  
        ppe_image_collection = mongodb.database.ppe_image_detection_results
        ppe_image_results = await ppe_image_collection.find({}).sort("timestamp", -1).limit(limit).to_list(length=limit)
        
        # Convert ObjectIds to strings
        for result in ppe_video_results + ppe_image_results:
            if "_id" in result:
                result["_id"] = str(result["_id"])
            if "timestamp" in result and hasattr(result["timestamp"], "isoformat"):
                result["timestamp"] = result["timestamp"].isoformat()
        
        return JSONResponse({
            "success": True,
            "ppe_video_results": ppe_video_results,
            "ppe_image_results": ppe_image_results,
            "total_video": len(ppe_video_results),
            "total_image": len(ppe_image_results)
        })
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve PPE history: {e}")

@app.get("/price-insights-history") 
async def get_price_insights_history(limit: int = 10):
    """Get recent Price Insights results"""
    try:
        from .database import mongodb
        if mongodb.database is None:
            raise HTTPException(status_code=500, detail="Database not connected")
        
        collection = mongodb.database.price_insights_results
        results = await collection.find(
            {},
            {
                "forecast_data.price_forecast": 0,  # Exclude large forecast arrays for listing
                "forecast_data.demand_forecast": 0
            }
        ).sort("timestamp", -1).limit(limit).to_list(length=limit)
        
        # Convert ObjectIds to strings
        for result in results:
            if "_id" in result:
                result["_id"] = str(result["_id"])
            if "timestamp" in result and hasattr(result["timestamp"], "isoformat"):
                result["timestamp"] = result["timestamp"].isoformat()
        
        return JSONResponse({
            "success": True,
            "results": results,
            "count": len(results)
        })
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve Price Insights history: {e}")

@app.get("/analytics-summary")
async def get_analytics_summary():
    """Get overall analytics summary across all features"""
    try:
        from .database import mongodb
        if mongodb.database is None:
            raise HTTPException(status_code=500, detail="Database not connected")
        
        summary = {}
        
        # Defect Detection Stats
        detection_collection = mongodb.database.detection_results
        detection_count = await detection_collection.count_documents({})
        summary["defect_detection"] = {
            "total_analyses": detection_count,
            "collection": "detection_results"
        }
        
        # PPE Detection Stats
        ppe_video_collection = mongodb.database.ppe_detection_results
        ppe_video_count = await ppe_video_collection.count_documents({})
        
        ppe_image_collection = mongodb.database.ppe_image_detection_results
        ppe_image_count = await ppe_image_collection.count_documents({})
        
        summary["ppe_detection"] = {
            "total_video_analyses": ppe_video_count,
            "total_image_analyses": ppe_image_count,
            "video_collection": "ppe_detection_results",
            "image_collection": "ppe_image_detection_results"
        }
        
        # Price Insights Stats
        price_collection = mongodb.database.price_insights_results
        price_count = await price_collection.count_documents({})
        summary["price_insights"] = {
            "total_forecasts": price_count,
            "collection": "price_insights_results"
        }
        
        # Overall totals
        summary["totals"] = {
            "total_analyses": detection_count + ppe_video_count + ppe_image_count + price_count,
            "defect_analyses": detection_count,
            "safety_analyses": ppe_video_count + ppe_image_count,
            "forecast_analyses": price_count
        }
        
        return JSONResponse({
            "success": True,
            "summary": summary,
            "timestamp": datetime.utcnow().isoformat()
        })
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get analytics summary: {e}")


@app.get("/test-video-output")
async def test_video_output():
    """Test endpoint to check video output directory and files"""
    try:
        import glob
        
        # Check if outputs directory exists
        outputs_exist = os.path.exists(outputs_dir)
        
        # List all video files in outputs directory
        video_files = []
        if outputs_exist:
            video_patterns = ['*.mp4', '*.avi', '*.mov']
            for pattern in video_patterns:
                video_files.extend(glob.glob(os.path.join(outputs_dir, pattern)))
        
        # Get file info
        file_info = []
        for file_path in video_files:
            try:
                stat = os.stat(file_path)
                file_info.append({
                    "filename": os.path.basename(file_path),
                    "size_mb": round(stat.st_size / (1024 * 1024), 2),
                    "url": f"/outputs/{os.path.basename(file_path)}",
                    "full_path": file_path,
                    "exists": os.path.exists(file_path)
                })
            except Exception as e:
                file_info.append({
                    "filename": os.path.basename(file_path),
                    "error": str(e)
                })
        
        return JSONResponse({
            "success": True,
            "outputs_directory": outputs_dir,
            "outputs_exist": outputs_exist,
            "video_files_count": len(video_files),
            "video_files": file_info,
            "static_mount_info": {
                "mount_path": "/outputs",
                "directory": outputs_dir
            }
        })
        
    except Exception as e:
        return JSONResponse({
            "success": False,
            "error": str(e)
        }, status_code=500)


@app.get("/test-ppe-detector")
async def test_ppe_detector():
    """Test PPE detector functionality"""
    try:
        if not PPE_AVAILABLE or not ppe_detector:
            return JSONResponse({
                "success": False,
                "error": "PPE detector not available"
            })
        
        # Get model info
        model_info = ppe_detector.get_model_info()
        
        # Test with a simple dummy image
        import numpy as np
        dummy_image = np.zeros((480, 640, 3), dtype=np.uint8)
        
        # Test detection
        result = ppe_detector.detect_image(dummy_image, 0.5)
        
        return JSONResponse({
            "success": True,
            "model_info": model_info,
            "test_detection": {
                "success": "error" not in result,
                "result": result if "error" not in result else {"error": result["error"]}
            }
        })
        
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"❌ PPE Detector Test Error: {error_details}")
        return JSONResponse({
            "success": False,
            "error": str(e),
            "details": error_details
        }, status_code=500)@app.post(
"/test-ppe-video-minimal")
async def test_ppe_video_minimal(video: UploadFile = File(...)):
    """Minimal PPE video test to isolate issues"""
    try:
        print(f"🧪 Testing PPE video processing with file: {video.filename}")
        
        # Save upload to temp file
        temp_path = _save_upload_to_temp(video)
        print(f"📁 Temp file created: {temp_path}")
        
        # Validate video
        _validate_video_readable(temp_path)
        print(f"✅ Video validation passed")
        
        # Test basic detection without optimizations first
        result = ppe_detector.detect_video(temp_path, "test_output.mp4", 0.5)
        print(f"🎯 Detection result keys: {list(result.keys())}")
        
        # Clean up
        if os.path.exists(temp_path):
            os.remove(temp_path)
            
        return JSONResponse({
            "success": True,
            "message": "Basic PPE detection test passed",
            "result_keys": list(result.keys()),
            "has_error": "error" in result
        })
        
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"❌ Minimal PPE Test Error: {error_details}")
        return JSONResponse({
            "success": False,
            "error": str(e),
            "details": error_details
        }, status_code=500)