import requests
import os

def test_video_detection():
    url = "http://localhost:8000/detect"
    video_path = "videos/Car_Manufacturing_with_Imperfections_Video.mp4"
    
    # Check if video exists
    if not os.path.exists(video_path):
        print(f"Video file not found: {video_path}")
        return
    
    # Prepare the request
    with open(video_path, 'rb') as video_file:
        files = {'video': video_file}
        data = {
            'visualize': 'true',
            'save_annotated': 'true',
            'output_path': 'outputs/annotated_video.mp4'
        }
        
        print("Sending request to detection API...")
        print(f"Video: {video_path}")
        print(f"Output will be saved to: outputs/annotated_video.mp4")
        
        try:
            response = requests.post(url, files=files, data=data)
            
            if response.status_code == 200:
                result = response.json()
                print("\n✅ Detection completed successfully!")
                print(f"Frames processed: {result.get('frames_processed', 'N/A')}")
                print(f"Detection counts: {result.get('counts', {})}")
                print(f"Full response: {result}")
                
                # Check if annotated video was created
                if result.get('annotated_video'):
                    print(f"Annotated video path in response: {result['annotated_video']}")
                    if os.path.exists(result['annotated_video']):
                        print(f"✅ Annotated video file exists: {result['annotated_video']}")
                        file_size = os.path.getsize(result['annotated_video'])
                        print(f"File size: {file_size / (1024*1024):.2f} MB")
                    else:
                        print(f"❌ Annotated video file not found: {result['annotated_video']}")
                else:
                    print("❌ No annotated_video field in response")
                    
                # Check outputs directory
                print("\nChecking outputs directory:")
                if os.path.exists("outputs"):
                    files = os.listdir("outputs")
                    if files:
                        for f in files:
                            full_path = os.path.join("outputs", f)
                            size = os.path.getsize(full_path) / (1024*1024)
                            print(f"  - {f} ({size:.2f} MB)")
                    else:
                        print("  - Directory is empty")
                else:
                    print("  - outputs directory doesn't exist")
            else:
                print(f"❌ Error: {response.status_code}")
                print(response.text)
                
        except requests.exceptions.ConnectionError:
            print("❌ Could not connect to the API. Make sure the server is running on http://localhost:8000")
        except Exception as e:
            print(f"❌ Error: {e}")

if __name__ == "__main__":
    test_video_detection()