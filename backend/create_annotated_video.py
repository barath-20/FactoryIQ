import os
import cv2
import numpy as np
from dotenv import load_dotenv
from inference import InferencePipeline

# Load environment variables
load_dotenv()

ROBOFLOW_API_KEY = os.getenv("ROBOFLOW_API_KEY")
MODEL_ID = os.getenv("ROBOFLOW_MODEL_ID", "scratches-and-dents-detection-f6zsg/1")
CONFIDENCE_THRESHOLD = 0.08
IOU_THRESHOLD = 0.5

# Set API key for inference
os.environ["ROBOFLOW_API_KEY"] = ROBOFLOW_API_KEY

class VideoAnnotator:
    def __init__(self, output_path):
        self.output_path = output_path
        self.writer = None
        self.frame_count = 0
        self.detection_counts = {}
        
        # Colors for different classes
        self.class_colors = {
            'scratch': (0, 0, 255),      # Red
            'dent': (255, 0, 0),         # Blue  
            'dirt': (0, 255, 0),         # Green
            'Broken Glass': (255, 0, 255), # Magenta
            'runs': (0, 255, 255),       # Cyan
            'water marks': (255, 255, 0)  # Yellow
        }
        
    def __call__(self, prediction, frame):
        try:
            # Convert VideoFrame to numpy array
            if hasattr(frame, 'image'):
                frame_array = frame.image
            elif hasattr(frame, 'numpy'):
                frame_array = frame.numpy()
            else:
                frame_array = np.array(frame)
            
            # Initialize video writer on first frame
            if self.writer is None:
                height, width = frame_array.shape[:2]
                fourcc = cv2.VideoWriter_fourcc(*'mp4v')
                self.writer = cv2.VideoWriter(self.output_path, fourcc, 20.0, (width, height))
                print(f"Initialized video writer: {width}x{height}")
            
            # Get predictions
            preds = []
            if isinstance(prediction, dict):
                preds = prediction.get("predictions") or prediction.get("detections") or []
            elif hasattr(prediction, "predictions"):
                preds = getattr(prediction, "predictions")
            
            # Draw bounding boxes and labels
            for det in preds:
                # Get detection info
                x = det.get("x")
                y = det.get("y") 
                w = det.get("width") or det.get("w")
                h = det.get("height") or det.get("h")
                cls_name = det.get("class") or det.get("class_name") or det.get("label") or "unknown"
                confidence = det.get("confidence") or det.get("score") or 0.0
                
                # Skip if missing coordinates
                if None in [x, y, w, h]:
                    continue
                    
                # Convert to integers
                try:
                    x, y, w, h = float(x), float(y), float(w), float(h)
                    x1 = int(x - w/2)
                    y1 = int(y - h/2) 
                    x2 = int(x + w/2)
                    y2 = int(y + h/2)
                except:
                    continue
                
                # Get color for this class
                color = self.class_colors.get(cls_name, (128, 128, 128))
                
                # Draw bounding box
                cv2.rectangle(frame_array, (x1, y1), (x2, y2), color, 2)
                
                # Draw label with confidence
                label = f"{cls_name}: {confidence:.2f}"
                label_size = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)[0]
                
                # Draw label background
                cv2.rectangle(frame_array, (x1, y1 - label_size[1] - 10), 
                            (x1 + label_size[0], y1), color, -1)
                
                # Draw label text
                cv2.putText(frame_array, label, (x1, y1 - 5), 
                          cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
                
                # Count detections
                self.detection_counts[cls_name] = self.detection_counts.get(cls_name, 0) + 1
            
            # Write frame to output video
            if self.writer:
                self.writer.write(frame_array)
                self.frame_count += 1
                
                # Print progress every 30 frames
                if self.frame_count % 30 == 0:
                    print(f"Processed {self.frame_count} frames...")
                    
        except Exception as e:
            print(f"Error processing frame: {e}")
    
    def release(self):
        if self.writer:
            self.writer.release()
            print(f"\n✅ Video saved to: {self.output_path}")
            print(f"Total frames processed: {self.frame_count}")
            print(f"Detection counts: {self.detection_counts}")

def create_annotated_video():
    input_video = "videos/Car_Manufacturing_with_Imperfections_Video.mp4"
    output_video = "outputs/annotated_video.mp4"
    
    # Check input video exists
    if not os.path.exists(input_video):
        print(f"❌ Input video not found: {input_video}")
        return
    
    # Create outputs directory
    os.makedirs("outputs", exist_ok=True)
    
    print(f"🎬 Processing video: {input_video}")
    print(f"📹 Output will be saved to: {output_video}")
    print(f"🤖 Using model: {MODEL_ID}")
    print(f"🎯 Confidence threshold: {CONFIDENCE_THRESHOLD}")
    
    # Create annotator
    annotator = VideoAnnotator(output_video)
    
    try:
        # Create inference pipeline
        pipeline = InferencePipeline.init(
            model_id=MODEL_ID,
            video_reference=input_video,
            on_prediction=annotator,
            confidence=CONFIDENCE_THRESHOLD,
            iou_threshold=IOU_THRESHOLD,
        )
        
        print("🚀 Starting video processing...")
        pipeline.start()
        pipeline.join()
        
        # Release video writer
        annotator.release()
        
        # Verify output file
        if os.path.exists(output_video):
            file_size = os.path.getsize(output_video) / (1024 * 1024)
            print(f"📁 File size: {file_size:.2f} MB")
        else:
            print("❌ Output video was not created")
            
    except Exception as e:
        print(f"❌ Error: {e}")
        annotator.release()

if __name__ == "__main__":
    create_annotated_video()