import React, { useRef, useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import config from '../config';

const VideoAnalyzer = ({ videoFile, onDetectionResults, isProcessing, setIsProcessing }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [detectionData, setDetectionData] = useState(null);
  const [showBoundingBoxes, setShowBoundingBoxes] = useState(false);
  const [videoSrc, setVideoSrc] = useState('');

  // Simple video source management
  useEffect(() => {
    if (videoFile) {
      console.log('📹 Setting up video:', videoFile.name, videoFile.type);
      const url = URL.createObjectURL(videoFile);
      setVideoSrc(url);

      return () => {
        URL.revokeObjectURL(url);
      };
    }
  }, [videoFile]);

  // Handle window resize to maintain video dimensions
  useEffect(() => {
    const handleResize = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas) {
        canvas.width = video.clientWidth;
        canvas.height = video.clientHeight;
        console.log('🔄 Window resized - Video display dimensions:', video.clientWidth, 'x', video.clientHeight);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Draw bounding boxes on canvas overlay
  const drawBoundingBoxes = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !detectionData || !showBoundingBoxes) {
      return;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Get current video time and find corresponding frame
    const currentTime = video.currentTime;
    const fps = 30; // Assume 30 fps, could be dynamic
    const currentFrame = Math.floor(currentTime * fps);

    // Find detections for current frame
    const frameData = detectionData.frames?.find(f =>
      Math.abs(f.frame_index - currentFrame) <= 2 // Allow some tolerance
    );

    if (!frameData || !frameData.detections) return;

    // Calculate scaling factors
    const scaleX = canvas.width / video.videoWidth;
    const scaleY = canvas.height / video.videoHeight;

    // Color mapping for different defect types
    const colorMap = {
      'scratch': '#FF0000',      // Red
      'dent': '#0000FF',         // Blue  
      'dirt': '#00FF00',         // Green
      'broken glass': '#FF00FF', // Magenta
      'runs': '#00FFFF',         // Cyan
      'water marks': '#FFA500'   // Orange
    };

    // Draw each detection
    frameData.detections.forEach(detection => {
      const { bbox, class: className, confidence } = detection;
      if (!bbox) return;

      // Backend now returns coordinates scaled to original video dimensions
      // We need to scale them to the current canvas display size
      const videoToCanvasScaleX = canvas.width / video.videoWidth;
      const videoToCanvasScaleY = canvas.height / video.videoHeight;

      // Convert center coordinates to corner coordinates and scale to canvas
      const x1 = (bbox.x - bbox.width / 2) * videoToCanvasScaleX;
      const y1 = (bbox.y - bbox.height / 2) * videoToCanvasScaleY;
      const width = bbox.width * videoToCanvasScaleX;
      const height = bbox.height * videoToCanvasScaleY;

      // Get color for this class
      const color = colorMap[className?.toLowerCase()] || '#00FF00';

      // Draw bounding box
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.strokeRect(x1, y1, width, height);

      // Draw label background
      const label = `${className} ${confidence ? confidence.toFixed(2) : ''}`;
      ctx.font = '14px Arial';
      const textMetrics = ctx.measureText(label);
      const textWidth = textMetrics.width;
      const textHeight = 20;

      ctx.fillStyle = color;
      ctx.fillRect(x1, Math.max(0, y1 - textHeight), textWidth + 10, textHeight);

      // Draw label text
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, x1 + 5, Math.max(15, y1 - 5));
    });
  }, [detectionData, showBoundingBoxes]);

  // Update canvas size when video loads
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (video && canvas) {
      const updateCanvasSize = () => {
        canvas.width = video.clientWidth;
        canvas.height = video.clientHeight;
        drawBoundingBoxes();
      };

      video.addEventListener('loadedmetadata', updateCanvasSize);
      video.addEventListener('timeupdate', drawBoundingBoxes);

      return () => {
        video.removeEventListener('loadedmetadata', updateCanvasSize);
        video.removeEventListener('timeupdate', drawBoundingBoxes);
      };
    }
  }, [drawBoundingBoxes]);

  const processVideoForDetection = useCallback(async () => {
    if (!videoFile || isProcessing) {
      console.log('❌ Cannot process: no video file or already processing');
      console.log('Video file:', videoFile);
      console.log('Is processing:', isProcessing);
      return;
    }

    console.log('🚀 Starting video analysis for:', videoFile.name);
    setIsProcessing(true);

    // First test backend connectivity
    try {
      console.log('🔌 Testing backend connection first...');
      const healthCheck = await axios.get(`${config.API_URL}/health`, { timeout: 5000 });
      console.log('✅ Backend health check passed:', healthCheck.data);
    } catch (healthError) {
      console.error('❌ Backend health check failed:', healthError);
      setIsProcessing(false);
      onDetectionResults({ error: 'Backend server is not accessible. Please check if it\'s running on port 8000.' });
      return;
    }

    try {
      const formData = new FormData();
      formData.append('video', videoFile);
      formData.append('detailed', 'true'); // Get frame-by-frame detection data
      formData.append('confidence', '0.08');
      formData.append('iou', '0.5');
      formData.append('max_frames', '300'); // Limit for performance
      formData.append('frame_skip', '2'); // Process every 2nd frame for speed
      formData.append('max_resolution', '640'); // Limit resolution for speed

      console.log('📡 Sending request to backend API...');
      console.log('📋 Form data details:', {
        videoName: videoFile.name,
        videoSize: `${(videoFile.size / 1024 / 1024).toFixed(2)} MB`,
        videoType: videoFile.type,
        formDataEntries: Array.from(formData.entries()).map(([key, value]) =>
          key === 'video' ? [key, `File: ${value.name}`] : [key, value]
        )
      });

      const response = await axios.post(`${config.API_URL}/detect`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        timeout: 300000, // 5 minutes
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          console.log(`📤 Upload progress: ${percentCompleted}%`);
        }
      });

      console.log('✅ Backend response received:', response.data);

      // Store detection data for real-time overlay
      if (response.data.frames && response.data.frames.length > 0) {
        setDetectionData(response.data);
        setShowBoundingBoxes(true);
        console.log('🎯 Detection data loaded:', response.data.frames.length, 'frames');
        console.log('📊 Total detections:', response.data.counts);

        // Log scaling information for debugging
        if (response.data.processing_info) {
          const info = response.data.processing_info;
          console.log('📐 Processing info:', {
            originalDimensions: info.original_dimensions,
            processedDimensions: info.processed_dimensions,
            scaleFactors: info.scale_factors,
            optimizationUsed: info.optimization_used
          });
        }

        // Log first detection for coordinate verification
        if (response.data.frames[0]?.detections?.length > 0) {
          const firstDetection = response.data.frames[0].detections[0];
          console.log('🔍 First detection coordinates:', {
            scaled: firstDetection.bbox,
            original: firstDetection.original_bbox,
            scaleFactors: firstDetection.scale_factors
          });
        }
      } else {
        console.log('⚠️ No detection frames in response');
      }

      // Call parent callback with results
      onDetectionResults(response.data);

    } catch (error) {
      console.error('❌ Detection request failed:', error);
      console.error('Error details:', {
        message: error.message,
        code: error.code,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data
      });

      let errorMessage = 'Unknown error occurred';
      if (error.code === 'ECONNREFUSED') {
        errorMessage = 'Backend server not running on port 8000';
      } else if (error.code === 'ECONNABORTED') {
        errorMessage = 'Request timeout - video processing took too long';
      } else if (error.response?.status) {
        errorMessage = `Server error: ${error.response.status} ${error.response.statusText}`;
      } else {
        errorMessage = error.message;
      }

      onDetectionResults({ error: errorMessage });
    } finally {
      setIsProcessing(false);
      console.log('🏁 Processing completed');
    }
  }, [videoFile, isProcessing, onDetectionResults, setIsProcessing]);

  // Test function
  const testVideo = () => {
    console.log('🧪 Testing video display');
    console.log('Video element:', videoRef.current);
    console.log('Video src:', videoSrc);
    console.log('Video file:', videoFile);

    if (videoFile) {
      console.log('📁 File details:', {
        name: videoFile.name,
        size: videoFile.size,
        type: videoFile.type,
        lastModified: new Date(videoFile.lastModified)
      });
    }

    if (videoRef.current) {
      const video = videoRef.current;
      console.log('🎬 Video element state:', {
        src: video.src,
        currentSrc: video.currentSrc,
        readyState: video.readyState,
        networkState: video.networkState,
        error: video.error,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight
      });
    }
  };

  // Test backend connection
  const testBackend = async () => {
    console.log('🔌 Testing backend connection...');
    try {
      const response = await axios.get('http://localhost:8000/health', { timeout: 5000 });
      console.log('✅ Backend health check:', response.data);
      alert(`Backend is running! Status: ${response.data.status}, Roboflow: ${response.data.roboflow_configured}`);
    } catch (error) {
      console.error('❌ Backend connection failed:', error);
      alert(`Backend connection failed: ${error.message}`);
    }
  };

  return (
    <div className="relative w-full">
      <div className="video-container relative">
        {/* Video Toggle Buttons - Show after processing */}
        {detectionData && (
          <div className="mb-4 flex space-x-2 justify-center">
            <button
              onClick={() => setShowBoundingBoxes(false)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 ${!showBoundingBoxes
                ? 'bg-cyber-blue text-dark-bg shadow-lg shadow-cyber-blue/50'
                : 'bg-dark-bg/60 text-gray-300 hover:bg-dark-bg/80 border border-gray-600'
                }`}
            >
              📹 Original Video
            </button>
            <button
              onClick={() => setShowBoundingBoxes(true)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 ${showBoundingBoxes
                ? 'bg-cyber-green text-dark-bg shadow-lg shadow-cyber-green/50'
                : 'bg-dark-bg/60 text-gray-300 hover:bg-dark-bg/80 border border-gray-600'
                }`}
            >
              🎯 Live Bounding Boxes
            </button>
          </div>
        )}

        {/* Video Container with Canvas Overlay */}
        <div className="relative">
          {/* Show placeholder when no video */}
          {!videoSrc && (
            <div className="video-display rounded-lg bg-gray-900 border-2 border-gray-600 flex items-center justify-center">
              <div className="text-center text-gray-400">
                <div className="text-4xl mb-2">📹</div>
                <div className="text-sm">No video loaded</div>
                <div className="text-xs mt-1">Upload a video to get started</div>
              </div>
            </div>
          )}

          {/* Video display - Full width camera monitor with proper aspect ratio */}
          {videoSrc && (
            <video
              ref={videoRef}
              controls
              preload="metadata"
              playsInline
              src={videoSrc}
              className={`video-display rounded-lg bg-gray-900 border-2 ${showBoundingBoxes ? 'border-cyber-green/50' : 'border-cyber-blue/50'
                }`}
              onLoadStart={() => {
                console.log('📹 Video load started');
                console.log('🔗 Video source:', videoSrc);
              }}
              onLoadedMetadata={() => {
                console.log('✅ Video metadata loaded');
                const video = videoRef.current;
                const canvas = canvasRef.current;
                if (video && canvas) {
                  console.log('📐 Video dimensions:', video.videoWidth, 'x', video.videoHeight);
                  console.log('📺 Display dimensions:', video.clientWidth, 'x', video.clientHeight);
                  console.log('🎯 Aspect ratio:', (video.videoWidth / video.videoHeight).toFixed(2));

                  // Set canvas size to match video display
                  canvas.width = video.clientWidth;
                  canvas.height = video.clientHeight;
                }
              }}
              onCanPlay={() => {
                console.log('✅ Video can play');
                const video = videoRef.current;
                if (video) {
                  console.log('🎬 Video ready - Duration:', video.duration, 'seconds');
                }
              }}
              onError={(e) => {
                console.error('❌ Video error:', e.target.error);
                console.error('Video source:', e.target.src);
                console.error('Video file:', videoFile);
                if (e.target.error) {
                  console.error('Error code:', e.target.error.code);
                  console.error('Error message:', e.target.error.message);
                }
              }}
              onLoadedData={() => {
                console.log('📊 Video data loaded');
              }}
            >
              Your browser does not support the video tag.
            </video>
          )}

          {/* Canvas overlay for bounding boxes */}
          <canvas
            ref={canvasRef}
            className={`absolute top-0 left-0 pointer-events-none rounded-lg ${showBoundingBoxes ? 'opacity-100' : 'opacity-0'
              }`}
            style={{
              width: '100%',
              height: '100%',
              transition: 'opacity 0.3s ease'
            }}
          />
        </div>

        {/* Processing overlay */}
        {isProcessing && (
          <div className="absolute inset-0 bg-dark-bg/80 backdrop-blur-sm rounded-lg flex items-center justify-center z-20">
            <div className="text-center">
              <div className="w-8 h-8 border-2 border-cyber-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <p className="text-cyber-blue text-sm">Fast AI Analysis in Progress...</p>
              <p className="text-gray-400 text-xs mt-1">Optimized for speed • Processing every 2nd frame</p>
              <p className="text-gray-500 text-xs mt-1">Expected time: 30-60 seconds</p>
            </div>
          </div>
        )}

        {/* Status indicators */}
        <div className="absolute top-2 right-2 flex flex-col space-y-1 z-10">
          {showBoundingBoxes && detectionData && (
            <div className="bg-cyber-green/80 text-dark-bg px-3 py-1 rounded text-sm font-bold animate-pulse">
              🎯 LIVE DETECTION
            </div>
          )}
          {!showBoundingBoxes && detectionData && (
            <div className="bg-cyber-blue/80 text-white px-3 py-1 rounded text-sm font-bold">
              📹 ORIGINAL
            </div>
          )}
        </div>

        {/* Clean status indicator */}
        {detectionData && (
          <div className="absolute bottom-2 left-2 bg-dark-bg/90 px-3 py-2 rounded text-xs text-gray-300 z-10">
            <div className="flex items-center space-x-3">
              <span>📊 {Object.values(detectionData.counts || {}).reduce((a, b) => a + b, 0)} Defects Found</span>
              <span>•</span>
              <span>🎬 {detectionData.frames?.length || 0} Frames</span>
            </div>
          </div>
        )}
      </div>

      {/* Control buttons */}
      <div className="mt-2 flex space-x-2">
        {!isProcessing && (
          <button
            onClick={processVideoForDetection}
            className="flex-1 py-2 bg-gradient-to-r from-cyber-blue/20 to-cyber-green/20 border border-cyber-blue/50 text-cyber-blue font-medium rounded-lg hover:bg-gradient-to-r hover:from-cyber-blue/30 hover:to-cyber-green/30 transition-all duration-300"
          >
            🔍 Analyze for Defects
          </button>
        )}

        {/* View History Button */}
        <button
          onClick={() => {
            // Navigate to detection history page
            window.location.href = '/detection-history';
          }}
          className="px-4 py-2 bg-gradient-to-r from-purple-500/20 to-blue-500/20 border border-purple-500/50 text-purple-400 font-medium rounded-lg hover:bg-gradient-to-r hover:from-purple-500/30 hover:to-blue-500/30 transition-all duration-300"
        >
          📊 View History
        </button>

        {/* Debug buttons - Hidden in production, only show on development */}
        {!isProcessing && process.env.NODE_ENV === 'development' && (
          <>
            <button
              onClick={testVideo}
              className="px-3 py-1 bg-gray-500/20 border border-gray-500/50 text-gray-400 font-medium rounded text-xs hover:bg-gray-500/30 transition-all duration-300"
            >
              Debug
            </button>
            <button
              onClick={testBackend}
              className="px-3 py-1 bg-gray-500/20 border border-gray-500/50 text-gray-400 font-medium rounded text-xs hover:bg-gray-500/30 transition-all duration-300"
            >
              Test API
            </button>
          </>
        )}
      </div>

      {/* Detection Legend - Show when viewing bounding boxes */}
      {detectionData && showBoundingBoxes && (
        <div className="mt-4 bg-dark-bg/30 p-4 rounded-lg border border-cyber-green/30">
          <div className="text-sm font-medium text-cyber-green mb-3">🎯 Bounding Box Legend</div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
            <div className="flex items-center space-x-2">
              <div className="w-4 h-4 bg-red-500 rounded border"></div>
              <span className="text-gray-300">Scratch</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-4 bg-blue-500 rounded border"></div>
              <span className="text-gray-300">Dent</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-4 bg-green-500 rounded border"></div>
              <span className="text-gray-300">Dirt</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-4 bg-purple-500 rounded border"></div>
              <span className="text-gray-300">Broken Glass</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-4 bg-cyan-400 rounded border"></div>
              <span className="text-gray-300">Runs</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-4 h-4 bg-orange-500 rounded border"></div>
              <span className="text-gray-300">Water Marks</span>
            </div>
          </div>
          <div className="mt-3 text-xs text-gray-400 border-t border-gray-600 pt-2">
            💡 Each defect is highlighted with colored bounding boxes and confidence scores
          </div>
        </div>
      )}

      {/* Info panel for original video */}
      {detectionData && !showBoundingBoxes && (
        <div className="mt-4 bg-dark-bg/30 p-3 rounded-lg">
          <div className="text-sm font-medium text-gray-300 mb-2">📹 Original Video</div>
          <div className="text-xs text-gray-400">
            💡 Click "🎯 Live Bounding Boxes" above to see real-time defect detection overlay
          </div>
        </div>
      )}
    </div>
  );
};

export default VideoAnalyzer;