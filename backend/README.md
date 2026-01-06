# Manufacturing Defect Detection API (FastAPI + Roboflow)

This FastAPI service accepts a manufacturing car video, runs the Roboflow model `scratches-and-dents-detection-f6zsg/1` using the InferencePipeline, and returns aggregated detection counts per class.

## Setup

1. Create a virtual environment (recommended).

```bash
python -m venv .venv
. .venv/Scripts/activate  # Windows PowerShell
```

2. Install dependencies.

```bash
pip install -r requirements.txt
```

3. Configure environment variables. Create a `.env` file in the project root:

```bash
ROBOFLOW_API_KEY=YOUR_API_KEY
ROBOFLOW_MODEL_ID=scratches-and-dents-detection-f6zsg/1
```

Replace `YOUR_API_KEY` with your Roboflow API key.

## Run

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- Health check: `GET http://localhost:8000/health`
- Detection: `POST http://localhost:8000/detect` with form-data file field named `video`

Example with `curl`:

```bash
curl -X POST http://localhost:8000/detect \
  -F "video=@path/to/your/video.mp4"
```

## Classes Counted

- Broken Glass
- dent
- dirt
- runs
- scratch
- water marks

The service processes the entire video and returns a JSON payload like:

```json
{
  "counts": {
    "scratch": 42,
    "dent": 5
  },
  "frames_processed": 1800
}
```

## Notes

- The service saves the upload to a temporary file, validates it with OpenCV, then streams it into the Roboflow InferencePipeline.
- Counts are aggregated across all frames and limited to the classes listed above.

## Configuration

Set these in your `.env` (defaults shown):

```bash
ROBOFLOW_API_KEY=YOUR_API_KEY
ROBOFLOW_MODEL_ID=scratches-and-dents-detection-f6zsg/1
CONFIDENCE_THRESHOLD=0.08     # 8%
IOU_THRESHOLD=0.5             # 50% overlap
OPACITY=0.75                  # 75% opacity for visualization
ENABLE_VISUALIZATION=0        # 1 to draw boxes locally while processing
```

On Windows with multiple Python versions, install dependencies with the py launcher:

```bash
py -3 -m pip install -r requirements.txt
```
