"""
PPE (Personal Protective Equipment) Detection Module
Uses YOLOv8 model to detect safety equipment like helmets, vests, etc.
"""

import os
import cv2
import numpy as np
from typing import Dict, List, Any, Tuple, Optional
import time

try:
    from ultralytics import YOLO
    YOLO_AVAILABLE = True
except ImportError:
    YOLO_AVAILABLE = False
    YOLO = None


class PPEDetector:
    def __init__(self, model_path: str = "models/best.pt"):
        """
        Initialize PPE detector with YOLOv8 model
        
        Args:
            model_path: Path to the YOLOv8 model file
        """
        self.model_path = model_path
        self.model = None
        self.loaded = False
        self.class_names = {}
        
        # Try to load the model
        self._load_model()
    
    def _load_model(self) -> bool:
        """Load the YOLOv8 model"""
        try:
            if not YOLO_AVAILABLE:
                print("⚠️ Ultralytics YOLO not available. Install with: pip install ultralytics")
                return False
            
            if not os.path.exists(self.model_path):
                print(f"⚠️ PPE model not found at {self.model_path}")
                return False
            
            self.model = YOLO(self.model_path)
            self.loaded = True
            
            # Get class names from model
            if hasattr(self.model, 'names'):
                self.class_names = self.model.names
            
            print(f"✅ PPE model loaded successfully from {self.model_path}")
            print(f"📋 Available classes: {list(self.class_names.values())}")
            return True
            
        except Exception as e:
            print(f"❌ Failed to load PPE model: {e}")
            self.loaded = False
            return False
    
    def get_model_info(self) -> Dict[str, Any]:
        """Get information about the loaded model"""
        return {
            "loaded": self.loaded,
            "model_path": self.model_path,
            "available": YOLO_AVAILABLE,
            "classes": self.class_names,
            "class_count": len(self.class_names) if self.class_names else 0
        }
    
    def detect_image(self, image: np.ndarray, confidence: float = 0.5) -> Dict[str, Any]:
        """
        Detect PPE in a single image
        
        Args:
            image: Input image as numpy array
            confidence: Confidence threshold for detections
            
        Returns:
            Dictionary with detection results
        """
        if not self.loaded or self.model is None:
            return {"error": "PPE model not loaded"}
        
        try:
            # Run inference
            results = self.model(image, conf=confidence, verbose=False)
            
            detections = []
            counts = {}
            
            for result in results:
                if result.boxes is not None:
                    boxes = result.boxes.cpu().numpy()
                    
                    for box in boxes:
                        # Extract box coordinates and info
                        x1, y1, x2, y2 = box.xyxy[0]
                        conf = box.conf[0]
                        cls_id = int(box.cls[0])
                        
                        # Get class name
                        class_name = self.class_names.get(cls_id, f"class_{cls_id}")
                        
                        # Count detections
                        counts[class_name] = counts.get(class_name, 0) + 1
                        
                        # Store detection
                        detections.append({
                            "class": class_name,
                            "confidence": float(conf),
                            "bbox": {
                                "x1": float(x1),
                                "y1": float(y1),
                                "x2": float(x2),
                                "y2": float(y2),
                                "width": float(x2 - x1),
                                "height": float(y2 - y1)
                            }
                        })
            
            return {
                "detections": detections,
                "counts": counts,
                "total_detections": len(detections)
            }
            
        except Exception as e:
            return {"error": f"Detection failed: {str(e)}"}
    
    def detect_video(self, video_path: str, output_path: str, confidence: float = 0.5, 
                    frame_skip: int = 2, max_resolution: int = 640, max_frames: Optional[int] = None) -> Dict[str, Any]:
        """
        Detect PPE in video and save annotated output with performance optimizations
        
        Args:
            video_path: Path to input video
            output_path: Path for output annotated video
            confidence: Confidence threshold for detections
            frame_skip: Process every Nth frame (default: 2 = every other frame)
            max_resolution: Maximum resolution for processing (default: 640px)
            max_frames: Maximum number of frames to process (default: None = all)
            
        Returns:
            Dictionary with detection results
        """
        if not self.loaded or self.model is None:
            return {"error": "PPE model not loaded"}
        
        try:
            print(f"🎬 Starting PPE video detection:")
            print(f"   📁 Input: {video_path}")
            print(f"   📁 Output: {output_path}")
            print(f"   📊 Confidence: {confidence}")
            print(f"   ⏭️ Frame skip: {frame_skip}")
            print(f"   📐 Max resolution: {max_resolution}")
            print(f"   🎬 Max frames: {max_frames}")
            
            cap = cv2.VideoCapture(video_path)
            if not cap.isOpened():
                return {"error": f"Could not open video file: {video_path}"}
            
            # Get video properties
            original_fps = int(cap.get(cv2.CAP_PROP_FPS))
            original_width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            original_height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            
            # Performance optimizations
            # 1. Reduce output FPS for faster processing
            output_fps = max(15, original_fps // frame_skip)
            
            # 2. Calculate optimal resolution while maintaining aspect ratio
            if max(original_width, original_height) > max_resolution:
                if original_width > original_height:
                    new_width = max_resolution
                    new_height = int((max_resolution * original_height) / original_width)
                else:
                    new_height = max_resolution
                    new_width = int((max_resolution * original_width) / original_height)
                # Ensure dimensions are even (required for some codecs)
                new_width = new_width - (new_width % 2)
                new_height = new_height - (new_height % 2)
                resize_needed = True
            else:
                new_width, new_height = original_width, original_height
                resize_needed = False
            
            # 3. Limit total frames for very long videos
            if max_frames and total_frames > max_frames:
                total_frames = max_frames
                print(f"⚡ Limiting processing to {max_frames} frames for speed")
            
            print(f"🎬 Processing video: {total_frames} frames")
            print(f"⚡ Optimizations: Skip every {frame_skip} frames, Resolution: {new_width}x{new_height}")
            print(f"📊 Original: {original_width}x{original_height}@{original_fps}fps → Output: {new_width}x{new_height}@{output_fps}fps")
            
            # Setup video writer with better codec compatibility
            # Try different codecs for better browser compatibility
            codecs_to_try = [
                ('avc1', '.mp4'),  # H.264 - best browser compatibility
                ('mp4v', '.mp4'),  # MPEG-4 Part 2
                ('XVID', '.avi'),  # Xvid
                ('MJPG', '.avi'),  # Motion JPEG
            ]
            
            out = None
            for fourcc_str, ext in codecs_to_try:
                try:
                    fourcc = cv2.VideoWriter_fourcc(*fourcc_str)
                    # Ensure output path has correct extension
                    base_path = os.path.splitext(output_path)[0]
                    test_output_path = base_path + ext
                    
                    out = cv2.VideoWriter(test_output_path, fourcc, output_fps, (new_width, new_height))
                    if out.isOpened():
                        output_path = test_output_path  # Update output path to successful one
                        print(f"✅ Using codec {fourcc_str} for output: {output_path}")
                        break
                    else:
                        out.release()
                        out = None
                except Exception as e:
                    print(f"⚠️ Codec {fourcc_str} failed: {e}")
                    if out:
                        out.release()
                        out = None
            
            if not out or not out.isOpened():
                cap.release()
                return {"error": "Could not create output video with any supported codec"}
            
            # Track counts differently for PPE - we want max/average, not total
            max_counts = {}  # Maximum count seen in any single frame
            total_counts = {}  # Sum for calculating averages
            frame_counts = []  # Store counts for each frame for analysis
            total_detections = 0
            frames_processed = 0
            frames_written = 0
            
            # Performance tracking
            import time
            start_time = time.time()
            last_progress_time = start_time
            
            frame_index = 0
            while True:
                ret, frame = cap.read()
                if not ret or (max_frames and frames_processed >= max_frames):
                    break
                
                frame_index += 1
                
                # Skip frames for speed (process every Nth frame)
                if frame_index % frame_skip != 0:
                    continue
                
                # Resize frame if needed for faster processing
                if resize_needed:
                    processing_frame = cv2.resize(frame, (new_width, new_height), interpolation=cv2.INTER_LINEAR)
                    output_frame = processing_frame  # Use resized frame for output too
                else:
                    processing_frame = frame
                    output_frame = frame
                
                # Detect PPE in frame (using smaller frame for faster inference)
                result = self.detect_image(processing_frame, confidence)
                
                if "error" not in result:
                    # Store frame counts for analysis
                    frame_counts.append(result["counts"])
                    
                    # Update maximum counts (most important for PPE - peak occupancy)
                    for class_name, count in result["counts"].items():
                        max_counts[class_name] = max(max_counts.get(class_name, 0), count)
                        total_counts[class_name] = total_counts.get(class_name, 0) + count
                    
                    total_detections += result["total_detections"]
                    
                    # Draw detections on frame
                    annotated_frame = self._draw_boxes(output_frame, result["detections"])
                else:
                    annotated_frame = output_frame
                
                # Write frame
                out.write(annotated_frame)
                frames_processed += 1
                frames_written += 1
                
                # Progress update with performance metrics
                current_time = time.time()
                elapsed = current_time - start_time  # Calculate elapsed time for each frame
                
                if frames_processed % 15 == 0 or (current_time - last_progress_time) > 2.0:
                    progress = (frame_index / total_frames) * 100
                    fps_actual = frames_processed / elapsed if elapsed > 0 else 0
                    eta = (total_frames - frame_index) / (frame_index / elapsed) if elapsed > 0 and frame_index > 0 else 0
                    
                    print(f"📊 Progress: {progress:.1f}% ({frame_index}/{total_frames}) | "
                          f"Processing: {fps_actual:.1f} fps | ETA: {eta:.0f}s")
                    last_progress_time = current_time
                
                # Early exit for very long videos to prevent timeout
                if elapsed > 120:  # 2 minutes max processing time
                    print(f"⏰ Stopping processing after 2 minutes to prevent timeout")
                    break
            
            cap.release()
            out.release()
            
            # Final performance report
            total_time = time.time() - start_time
            avg_fps = frames_written/total_time if total_time > 0 else 0
            print(f"✅ Processing complete: {frames_written} frames in {total_time:.1f}s "
                  f"({avg_fps:.1f} fps average)")
            
            # Calculate meaningful statistics for PPE detection
            avg_counts = {}
            if frames_processed > 0:
                for class_name, total in total_counts.items():
                    avg_counts[class_name] = round(total / frames_processed, 1)
            
            # Calculate compliance metrics
            person_max = max_counts.get("Person", 0)
            helmet_max = max_counts.get("Hardhat", 0)
            vest_max = max_counts.get("Safety Vest", 0)
            no_helmet_max = max_counts.get("NO-Hardhat", 0)
            no_mask_max = max_counts.get("NO-Mask", 0)
            no_vest_max = max_counts.get("NO-Safety Vest", 0)
            
            # Calculate compliance rate (percentage of people with proper PPE)
            compliance_rate = 0
            if person_max > 0:
                # Simple compliance: people with helmets and vests vs total people
                compliant_people = min(helmet_max, vest_max)
                compliance_rate = (compliant_people / person_max) * 100
            
            return {
                "counts": max_counts,  # Use maximum counts (most meaningful for PPE)
                "max_counts": max_counts,
                "avg_counts": avg_counts,
                "total_detections": total_detections,
                "frames_processed": frames_processed,
                "frames_written": frames_written,
                "output_path": output_path,
                "processing_time": total_time,
                "compliance_metrics": {
                    "max_people": person_max,
                    "max_helmets": helmet_max,
                    "max_vests": vest_max,
                    "compliance_rate": round(compliance_rate, 1),
                    "safety_violations": no_helmet_max + no_mask_max + no_vest_max
                },
                "video_info": {
                    "original_fps": original_fps,
                    "output_fps": output_fps,
                    "original_width": original_width,
                    "original_height": original_height,
                    "output_width": new_width,
                    "output_height": new_height,
                    "total_frames": total_frames,
                    "frame_skip": frame_skip,
                    "resize_applied": resize_needed
                }
            }
            
        except Exception as e:
            import traceback
            error_details = traceback.format_exc()
            print(f"❌ PPE Video Processing Error: {error_details}")
            
            if 'cap' in locals():
                cap.release()
            if 'out' in locals():
                out.release()
            return {"error": f"Video processing failed: {str(e)}", "details": error_details}
    
    def detect_stream(self, frame: np.ndarray, confidence: float = 0.5) -> Tuple[np.ndarray, Dict[str, Any]]:
        """
        Detect PPE in a single frame for streaming
        
        Args:
            frame: Input frame
            confidence: Confidence threshold
            
        Returns:
            Tuple of (annotated_frame, detection_results)
        """
        result = self.detect_image(frame, confidence)
        
        if "error" in result:
            return frame, result
        
        annotated_frame = self._draw_boxes(frame, result["detections"])
        return annotated_frame, result
    
    def _draw_boxes(self, image: np.ndarray, detections: List[Dict[str, Any]]) -> np.ndarray:
        """
        Draw bounding boxes on image
        
        Args:
            image: Input image
            detections: List of detection dictionaries
            
        Returns:
            Image with drawn bounding boxes
        """
        annotated = image.copy()
        
        # Color map for different classes
        colors = {
            "helmet": (0, 255, 0),      # Green
            "vest": (255, 165, 0),      # Orange
            "person": (255, 0, 0),      # Red
            "no-helmet": (0, 0, 255),   # Blue
            "no-vest": (255, 0, 255),   # Magenta
        }
        
        for detection in detections:
            bbox = detection["bbox"]
            class_name = detection["class"]
            confidence = detection["confidence"]
            
            # Get coordinates
            x1, y1 = int(bbox["x1"]), int(bbox["y1"])
            x2, y2 = int(bbox["x2"]), int(bbox["y2"])
            
            # Get color for class
            color = colors.get(class_name.lower(), (128, 128, 128))  # Default gray
            
            # Draw bounding box
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
            
            # Draw label
            label = f"{class_name}: {confidence:.2f}"
            label_size = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)[0]
            
            # Draw label background
            cv2.rectangle(annotated, 
                         (x1, y1 - label_size[1] - 10), 
                         (x1 + label_size[0], y1), 
                         color, -1)
            
            # Draw label text
            cv2.putText(annotated, label, (x1, y1 - 5), 
                       cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
        
        return annotated


# Create global instance
ppe_detector = PPEDetector()