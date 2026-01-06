# PPE Detection Model

This directory contains the trained PPE detection model.

## Model File

Place your `best.pt` file (trained YOLOv5/Ultralytics model) in this directory.

The model should be trained to detect the following PPE classes:
- hard_hat
- safety_vest  
- safety_glasses
- gloves
- safety_boots
- no_ppe
- person

## Usage

The PPE detector will automatically load the model from `models/best.pt` when the backend starts.

If the model file is not found, the system will show a warning but continue to function (useful for development).

## Model Training

This model was trained using YOLOv5/Ultralytics framework. The training notebook and dataset should be available separately.

## Performance

The model is optimized for real-time detection with:
- Video processing: ~20-30 FPS
- Image processing: <1 second
- Live streaming: ~1-2 FPS (depending on hardware)
