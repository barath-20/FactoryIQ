import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import { 
  FaVideo, FaImage, FaCamera, FaPlay, FaPause, FaStop, 
  FaUpload, FaHardHat, FaShieldAlt, FaEye, FaHands, 
  FaShoePrints, FaExclamationTriangle, FaCheckCircle,
  FaSpinner, FaDownload, FaTimes
} from 'react-icons/fa';

const PPEDetection = () => {
  const [activeTab, setActiveTab] = useState('video');
  const [isProcessing, setIsProcessing] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [confidence, setConfidence] = useState(0.5);
  const [frameSkip, setFrameSkip] = useState(3);
  const [maxResolution, setMaxResolution] = useState(640);
  const [fastMode, setFastMode] = useState(true);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  
  // Video detection states
  const [videoFile, setVideoFile] = useState(null);
  const [annotatedVideoPath, setAnnotatedVideoPath] = useState(null);
  const [annotatedSrc, setAnnotatedSrc] = useState('');
  const [showAnnotated, setShowAnnotated] = useState(false);
  const videoRef = useRef(null);
  
  // Image detection states
  const [imageFile, setImageFile] = useState(null);
  const [annotatedImage, setAnnotatedImage] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  
  // Stream detection states
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamResults, setStreamResults] = useState(null);
  const [wsConnection, setWsConnection] = useState(null);
  const videoStreamRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const streamTimerRef = useRef(null);
  // Streaming performance knobs
  const STREAM_FPS = 4; // target frames per second to send to backend
  const STREAM_MAX_WIDTH = 640; // downscale width for faster inference
  const STREAM_JPEG_QUALITY = 0.6; // 0..1 lower is faster/smaller

  // PPE class definitions
  // Keep names exactly matching backend class names for correct counting
  const ppeClasses = [
    { name: 'Hardhat', label: 'Hardhat', color: '#00ff88', icon: FaHardHat },
    { name: 'Mask', label: 'Mask', color: '#00c8ff', icon: FaShieldAlt },
    { name: 'NO-Hardhat', label: 'NO-Hardhat', color: '#ff0000', icon: FaExclamationTriangle },
    { name: 'NO-Mask', label: 'NO-Mask', color: '#c00000', icon: FaExclamationTriangle },
    { name: 'NO-Safety Vest', label: 'NO-Safety Vest', color: '#ff8000', icon: FaExclamationTriangle },
    { name: 'Person', label: 'Person', color: '#c8c8c8', icon: FaCheckCircle },
    { name: 'Safety Cone', label: 'Safety Cone', color: '#ffa500', icon: FaShieldAlt },
    { name: 'Safety Vest', label: 'Safety Vest', color: '#ffff00', icon: FaShieldAlt },
    { name: 'machinery', label: 'Machinery', color: '#ff00ff', icon: FaShoePrints },
    { name: 'vehicle', label: 'Vehicle', color: '#0000ff', icon: FaShoePrints }
  ];

  // Video Detection Functions
  const handleVideoUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      setVideoFile(file);
      setAnnotatedVideoPath(null);
      setShowAnnotated(false);
      setResults(null);
      setError(null);
    }
  };

  const processVideo = async () => {
    if (!videoFile || isProcessing) return;

    setIsProcessing(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('video', videoFile);
      formData.append('confidence', confidence.toString());
      formData.append('save_annotated', 'true');
      
      // Add performance optimization parameters
      if (fastMode) {
        formData.append('frame_skip', frameSkip.toString());
        formData.append('max_resolution', maxResolution.toString());
        formData.append('max_frames', '600'); // Limit to ~20 seconds
      }

      const response = await axios.post('http://localhost:8000/detect-ppe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300000
      });

      setResults(response.data);
      if (response.data.annotated_video) {
        setAnnotatedVideoPath(response.data.annotated_video);
        setTimeout(() => setShowAnnotated(true), 1000);
      }
    } catch (error) {
      setError(error.response?.data?.detail || error.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // Build playable annotated src with cache-buster and normalize path
  useEffect(() => {
    if (!annotatedVideoPath) return;
    const buildUrl = () => {
      let base = annotatedVideoPath;
      if (base.startsWith('/outputs/')) {
        base = `http://localhost:8000${base}`;
      } else if (base.startsWith('outputs/')) {
        const fname = base.split('/').pop();
        base = `http://localhost:8000/outputs/${fname}`;
      }
      const ts = Date.now();
      return `${base}${base.includes('?') ? '&' : '?'}t=${ts}`;
    };
    const url = buildUrl();
    console.log('🎬 Setting video URL:', url);
    setAnnotatedSrc(url);
    
    // Add error handling for video loading
    if (videoRef.current) {
      const video = videoRef.current;
      
      const handleLoadStart = () => console.log('📹 Video load started');
      const handleCanPlay = () => console.log('✅ Video can play');
      const handleError = (e) => {
        console.error('❌ Video error:', e);
        console.error('Video error details:', video.error);
      };
      const handleLoadedData = () => console.log('📊 Video data loaded');
      
      video.addEventListener('loadstart', handleLoadStart);
      video.addEventListener('canplay', handleCanPlay);
      video.addEventListener('error', handleError);
      video.addEventListener('loadeddata', handleLoadedData);
      
      video.load();
      
      // Cleanup listeners
      return () => {
        video.removeEventListener('loadstart', handleLoadStart);
        video.removeEventListener('canplay', handleCanPlay);
        video.removeEventListener('error', handleError);
        video.removeEventListener('loadeddata', handleLoadedData);
      };
    }
  }, [annotatedVideoPath, showAnnotated]);

  // Image Detection Functions
  const handleImageUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      setImageFile(file);
      setAnnotatedImage(null);
      setResults(null);
      setError(null);
      
      // Create preview
      const reader = new FileReader();
      reader.onload = (e) => setImagePreview(e.target.result);
      reader.readAsDataURL(file);
    }
  };

  const processImage = async () => {
    if (!imageFile || isProcessing) return;

    setIsProcessing(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('image', imageFile);
      formData.append('confidence', confidence.toString());

      const response = await axios.post('http://localhost:8000/detect-ppe-image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000
      });

      setResults(response.data);
      setAnnotatedImage(response.data.annotated_image);
    } catch (error) {
      setError(error.response?.data?.detail || error.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // Stream Detection Functions
  const startStream = async () => {
    if (isStreaming) return;
    
    // Ensure we're on the stream tab and canvas is available
    if (activeTab !== 'stream') {
      setError('Please switch to the Stream tab to start streaming');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 640, height: 480 } 
      });
      
      streamRef.current = stream;
      videoStreamRef.current.srcObject = stream;
      
      // Setup WebSocket connection
      const ws = new WebSocket('ws://localhost:8000/ws/ppe-stream');
      setWsConnection(ws);
      
      ws.onopen = () => {
        setIsStreaming(true);
        setError(null);
        console.log('WebSocket connected');

        // Start capturing frames only after WS is open
        const captureFrame = () => {
          if (!videoStreamRef.current || !ws || ws.readyState !== WebSocket.OPEN) return;
          // Ensure video metadata loaded
          const vw = videoStreamRef.current.videoWidth;
          const vh = videoStreamRef.current.videoHeight;
          if (!vw || !vh) {
            streamTimerRef.current = setTimeout(captureFrame, 250);
            return;
          }
          // Downscale to improve throughput while keeping aspect ratio
          const scale = Math.min(1, STREAM_MAX_WIDTH / vw);
          const tw = Math.max(1, Math.floor(vw * scale));
          const th = Math.max(1, Math.floor(vh * scale));
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            console.warn('Failed to get canvas context');
            return;
          }
          canvas.width = tw;
          canvas.height = th;
          ctx.drawImage(videoStreamRef.current, 0, 0, tw, th);
          try {
            const imageData = canvas.toDataURL('image/jpeg', STREAM_JPEG_QUALITY);
            ws.send(imageData);
          } catch (e) {
            console.warn('Failed to capture/send frame', e);
          }
          // Throttle to target FPS
          streamTimerRef.current = setTimeout(captureFrame, Math.max(50, Math.floor(1000 / STREAM_FPS)));
        };
        captureFrame();
      };
      
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.success) {
          setStreamResults(data);
          // Update canvas with annotated image only if we're on the stream tab
          if (activeTab === 'stream' && data.annotated_image) {
            const img = new Image();
            img.onload = () => {
              console.log('Image loaded, checking canvas...');
              const canvas = canvasRef.current;
              console.log('Canvas ref:', canvas);
              if (canvas) {
                console.log('Canvas exists, getting context...');
                const ctx = canvas.getContext('2d');
                console.log('Context:', ctx);
                if (ctx) {
                  canvas.width = img.width;
                  canvas.height = img.height;
                  ctx.drawImage(img, 0, 0);
                  console.log('Image drawn successfully');
                } else {
                  console.error('Failed to get canvas context');
                }
              } else {
                console.error('Canvas ref is null');
              }
            };
            img.onerror = () => {
              console.warn('Failed to load annotated image');
            };
            img.src = data.annotated_image;
          }
        } else if (data.error) {
          setError(data.error);
        }
      };
      
      ws.onclose = () => {
        setIsStreaming(false);
        console.log('WebSocket disconnected');
      };
      
      ws.onerror = () => {
        setError('WebSocket error');
      };
      
    } catch (error) {
      setError('Failed to access camera: ' + error.message);
    }
  };

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    if (wsConnection) {
      try { wsConnection.close(); } catch {}
      setWsConnection(null);
    }
    if (streamTimerRef.current) {
      clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    
    setIsStreaming(false);
    setStreamResults(null);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  // Stop streaming when switching away from stream tab
  useEffect(() => {
    if (activeTab !== 'stream' && isStreaming) {
      stopStream();
    }
  }, [activeTab, isStreaming]);

  const renderVideoTab = () => (
    <div className="space-y-6">
      {/* Video Upload */}
      <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold text-cyber-blue mb-4">Video Upload</h3>
        
        <div className="space-y-4">
          <div className="flex items-center space-x-4">
            <label className="flex-1">
              <input
                type="file"
                accept="video/*"
                onChange={handleVideoUpload}
                className="hidden"
                id="video-upload"
              />
              <div className="flex items-center justify-center w-full h-32 border-2 border-dashed border-cyber-blue/50 rounded-lg cursor-pointer hover:border-cyber-blue/80 transition-colors">
                <div className="text-center">
                  <FaVideo className="text-4xl text-cyber-blue mx-auto mb-2" />
                  <p className="text-gray-300">Click to upload video</p>
                  <p className="text-sm text-gray-400">MP4, AVI, MOV supported</p>
                </div>
              </div>
            </label>
          </div>

          {videoFile && (
            <div className="bg-dark-bg/30 p-4 rounded-lg">
              <p className="text-sm text-gray-300">
                Selected: {videoFile.name} ({(videoFile.size / 1024 / 1024).toFixed(2)} MB)
              </p>
            </div>
          )}

          {/* Basic Settings */}
          <div className="space-y-4">
            {/* Confidence Slider - Always Visible */}
            <div className="space-y-2">
              <label className="text-sm text-gray-300">Confidence Threshold: {confidence}</label>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.1"
                value={confidence}
                onChange={(e) => setConfidence(parseFloat(e.target.value))}
                className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer slider"
              />
            </div>

            {/* Fast Mode Toggle - Always Visible */}
            <div className="flex items-center justify-between">
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={fastMode}
                  onChange={(e) => setFastMode(e.target.checked)}
                  className="rounded"
                />
                <span className="text-sm text-cyber-green">⚡ Fast Mode (3-5x faster processing)</span>
              </label>
              
              {/* Advanced Settings Toggle */}
              <button
                type="button"
                onClick={() => setShowAdvancedSettings(!showAdvancedSettings)}
                className="text-xs text-gray-400 hover:text-cyber-blue transition-colors flex items-center space-x-1"
              >
                <span>Advanced Settings</span>
                <span className={`transform transition-transform ${showAdvancedSettings ? 'rotate-180' : ''}`}>
                  ▼
                </span>
              </button>
            </div>

            {/* Advanced Settings - Collapsible */}
            {showAdvancedSettings && (
              <div className="bg-dark-bg/20 p-4 rounded-lg border border-gray-600 space-y-3">
                <h4 className="text-sm font-medium text-gray-300 border-b border-gray-600 pb-2">
                  Advanced Performance Settings
                </h4>
                
                {fastMode && (
                  <>
                    {/* Frame Skip */}
                    <div className="space-y-2">
                      <label className="text-sm text-gray-300">
                        Frame Skip: {frameSkip} (process every {frameSkip} frames)
                      </label>
                      <input
                        type="range"
                        min="1"
                        max="5"
                        step="1"
                        value={frameSkip}
                        onChange={(e) => setFrameSkip(parseInt(e.target.value))}
                        className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer slider"
                      />
                      <div className="text-xs text-gray-400">
                        Higher values = faster processing, lower accuracy
                      </div>
                    </div>

                    {/* Max Resolution */}
                    <div className="space-y-2">
                      <label className="text-sm text-gray-300">
                        Max Resolution: {maxResolution}px
                      </label>
                      <select
                        value={maxResolution}
                        onChange={(e) => setMaxResolution(parseInt(e.target.value))}
                        className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"
                      >
                        <option value={480}>480p (Fastest)</option>
                        <option value={640}>640p (Fast)</option>
                        <option value={720}>720p (Balanced)</option>
                        <option value={1080}>1080p (Slow)</option>
                      </select>
                    </div>
                    
                    <div className="text-xs text-cyber-blue bg-cyber-blue/10 p-2 rounded">
                      💡 These settings fine-tune the balance between processing speed and accuracy
                    </div>
                  </>
                )}
                
                {!fastMode && (
                  <div className="text-sm text-gray-400 italic">
                    Enable Fast Mode to access advanced performance settings
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            onClick={processVideo}
            disabled={!videoFile || isProcessing}
            className="w-full py-3 bg-gradient-to-r from-cyber-blue/20 to-cyber-green/20 border border-cyber-blue/50 text-cyber-blue font-medium rounded-lg hover:bg-gradient-to-r hover:from-cyber-blue/30 hover:to-cyber-green/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isProcessing ? (
              <div className="flex items-center justify-center space-x-2">
                <FaSpinner className="animate-spin" />
                <span>Processing Video...</span>
              </div>
            ) : (
              <div className="flex items-center justify-center space-x-2">
                <FaPlay />
                <span>Analyze Video for PPE</span>
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Video Display */}
      {videoFile && (
        <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
          <h3 className="text-xl font-semibold text-cyber-blue mb-4">Video Preview</h3>
          
          <div className="relative">
            {/* Video Toggle Buttons */}
            {annotatedVideoPath && (
              <div className="mb-4 flex space-x-2 justify-center">
                <button
                  onClick={() => setShowAnnotated(false)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 ${
                    !showAnnotated 
                      ? 'bg-cyber-blue text-dark-bg shadow-lg shadow-cyber-blue/50' 
                      : 'bg-dark-bg/60 text-gray-300 hover:bg-dark-bg/80 border border-gray-600'
                  }`}
                >
                  📹 Original Video
                </button>
                <button
                  onClick={() => setShowAnnotated(true)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 ${
                    showAnnotated 
                      ? 'bg-cyber-green text-dark-bg shadow-lg shadow-cyber-green/50' 
                      : 'bg-dark-bg/60 text-gray-300 hover:bg-dark-bg/80 border border-gray-600'
                  }`}
                >
                  🎯 With PPE Detection
                </button>
              </div>
            )}

            <video
              ref={videoRef}
              controls
              key={showAnnotated ? 'annotated' : 'original'}
              className="w-full h-96 rounded-lg bg-gray-900 border-2 border-cyber-blue/50"
              style={{ minHeight: '400px', maxHeight: '500px' }}
            >
              <source 
                src={showAnnotated && annotatedVideoPath ? annotatedSrc : (videoFile ? URL.createObjectURL(videoFile) : '')} 
                type="video/mp4"
              />
              Your browser does not support the video tag.
            </video>

            {/* Processing Overlay */}
            {isProcessing && (
              <div className="absolute inset-0 bg-dark-bg/80 backdrop-blur-sm rounded-lg flex items-center justify-center">
                <div className="text-center">
                  <div className="w-8 h-8 border-2 border-cyber-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-cyber-blue text-sm">Analyzing PPE compliance...</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const renderImageTab = () => (
    <div className="space-y-6">
      {/* Image Upload */}
      <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold text-cyber-blue mb-4">Image Upload</h3>
        
        <div className="space-y-4">
          <div className="flex items-center space-x-4">
            <label className="flex-1">
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
                id="image-upload"
              />
              <div className="flex items-center justify-center w-full h-32 border-2 border-dashed border-cyber-blue/50 rounded-lg cursor-pointer hover:border-cyber-blue/80 transition-colors">
                <div className="text-center">
                  <FaImage className="text-4xl text-cyber-blue mx-auto mb-2" />
                  <p className="text-gray-300">Click to upload image</p>
                  <p className="text-sm text-gray-400">JPG, PNG, GIF supported</p>
                </div>
              </div>
            </label>
          </div>

          {imageFile && (
            <div className="bg-dark-bg/30 p-4 rounded-lg">
              <p className="text-sm text-gray-300">
                Selected: {imageFile.name} ({(imageFile.size / 1024).toFixed(2)} KB)
              </p>
            </div>
          )}

          {/* Confidence Slider */}
          <div className="space-y-2">
            <label className="text-sm text-gray-300">Confidence Threshold: {confidence}</label>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.1"
              value={confidence}
              onChange={(e) => setConfidence(parseFloat(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer slider"
            />
          </div>

          <button
            onClick={processImage}
            disabled={!imageFile || isProcessing}
            className="w-full py-3 bg-gradient-to-r from-cyber-blue/20 to-cyber-green/20 border border-cyber-blue/50 text-cyber-blue font-medium rounded-lg hover:bg-gradient-to-r hover:from-cyber-blue/30 hover:to-cyber-green/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isProcessing ? (
              <div className="flex items-center justify-center space-x-2">
                <FaSpinner className="animate-spin" />
                <span>Processing Image...</span>
              </div>
            ) : (
              <div className="flex items-center justify-center space-x-2">
                <FaEye />
                <span>Analyze Image for PPE</span>
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Image Display */}
      {(imagePreview || annotatedImage) && (
        <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
          <h3 className="text-xl font-semibold text-cyber-blue mb-4">Image Analysis</h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Original Image */}
            {imagePreview && (
              <div>
                <h4 className="text-sm font-medium text-gray-300 mb-2">Original Image</h4>
                <img
                  src={imagePreview}
                  alt="Original"
                  className="w-full max-h-96 object-contain rounded-lg border border-gray-600 bg-gray-900"
                />
              </div>
            )}

            {/* Annotated Image */}
            {annotatedImage && (
              <div>
                <h4 className="text-sm font-medium text-gray-300 mb-2">PPE Detection Results</h4>
                <img
                  src={annotatedImage}
                  alt="PPE Detection"
                  className="w-full max-h-96 object-contain rounded-lg border border-cyber-green/50 bg-gray-900"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const renderStreamTab = () => (
    <div className="space-y-6">
      {/* Stream Controls */}
      <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold text-cyber-blue mb-4">Live Camera Stream</h3>
        
        <div className="space-y-4">
          <div className="flex space-x-4">
            <button
              onClick={startStream}
              disabled={isStreaming}
              className="flex items-center space-x-2 px-6 py-3 bg-cyber-green/20 border border-cyber-green/50 text-cyber-green font-medium rounded-lg hover:bg-cyber-green/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FaPlay />
              <span>Start Live Detection</span>
            </button>
            
            <button
              onClick={stopStream}
              disabled={!isStreaming}
              className="flex items-center space-x-2 px-6 py-3 bg-red-500/20 border border-red-500/50 text-red-400 font-medium rounded-lg hover:bg-red-500/30 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FaStop />
              <span>Stop Stream</span>
            </button>
          </div>

          {/* Confidence Slider */}
          <div className="space-y-2">
            <label className="text-sm text-gray-300">Confidence Threshold: {confidence}</label>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.1"
              value={confidence}
              onChange={(e) => setConfidence(parseFloat(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer slider"
            />
          </div>
        </div>
      </div>

      {/* Stream Display */}
      <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold text-cyber-blue mb-4">Live Feed</h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Camera Feed */}
          <div>
            <h4 className="text-sm font-medium text-gray-300 mb-2">Camera Feed</h4>
            <div className="relative">
              <video
                ref={videoStreamRef}
                autoPlay
                muted
                playsInline
                className="w-full h-64 object-cover rounded-lg bg-gray-900 border border-gray-600"
              />
              {!isStreaming && (
                <div className="absolute inset-0 bg-dark-bg/80 backdrop-blur-sm rounded-lg flex items-center justify-center">
                  <div className="text-center">
                    <FaCamera className="text-4xl text-gray-400 mx-auto mb-2" />
                    <p className="text-gray-400">Camera feed will appear here</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Detection Results */}
          <div>
            <h4 className="text-sm font-medium text-gray-300 mb-2">PPE Detection</h4>
            <div className="relative">
              <canvas
                ref={canvasRef}
                width={640}
                height={480}
                className="w-full h-64 object-cover rounded-lg bg-gray-900 border border-cyber-green/50"
              />
              {!streamResults && (
                <div className="absolute inset-0 bg-dark-bg/80 backdrop-blur-sm rounded-lg flex items-center justify-center">
                  <div className="text-center">
                    <FaEye className="text-4xl text-gray-400 mx-auto mb-2" />
                    <p className="text-gray-400">Detection results will appear here</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderResults = () => {
    if (!results && !streamResults) return null;

    const currentResults = results || streamResults;
    const isStream = !!streamResults;

    return (
      <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold text-cyber-blue mb-4">
          {isStream ? 'Live Detection Results' : 'Detection Results'}
        </h3>
        
        {/* Compliance Summary - Most Important */}
        {currentResults.compliance_metrics && (
          <div className="bg-gradient-to-r from-cyber-blue/10 to-cyber-green/10 p-4 rounded-lg border border-cyber-blue/30 mb-6">
            <h4 className="text-lg font-semibold text-cyber-blue mb-3">Safety Compliance Summary</h4>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center">
                <p className="text-2xl font-bold text-white">{currentResults.compliance_metrics.max_people}</p>
                <p className="text-sm text-gray-300">Max People</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-cyber-green">{currentResults.compliance_metrics.compliance_rate}%</p>
                <p className="text-sm text-gray-300">Compliance Rate</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-cyber-blue">{currentResults.compliance_metrics.max_helmets}</p>
                <p className="text-sm text-gray-300">Helmets Detected</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-red-400">{currentResults.compliance_metrics.safety_violations}</p>
                <p className="text-sm text-gray-300">Safety Violations</p>
              </div>
            </div>
          </div>
        )}

        {/* PPE Detection Counts - Peak Detection */}
        <div className="mb-4">
          <h4 className="text-sm font-medium text-gray-300 mb-3">
            Peak Detection Counts {!isStream && '(Maximum detected in any frame)'}
          </h4>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {ppeClasses.map((ppeClass) => {
              const count = currentResults.counts?.[ppeClass.name] || 0;
              const Icon = ppeClass.icon;
              
              // Only show if count > 0 to reduce clutter
              if (count === 0 && !isStream) return null;
              
              return (
                <div
                  key={ppeClass.name}
                  className="bg-dark-bg/30 p-3 rounded-lg border border-gray-600"
                >
                  <div className="flex items-center space-x-2">
                    <Icon 
                      className="text-lg" 
                      style={{ color: ppeClass.color }}
                    />
                    <div>
                      <p className="text-xs text-gray-300">{ppeClass.label}</p>
                      <p className="text-lg font-bold text-white">{count}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Processing Stats */}
        <div className="bg-dark-bg/30 p-4 rounded-lg">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {!isStream && currentResults.frames_processed && (
              <div className="text-center">
                <p className="text-sm text-gray-300">Frames Processed</p>
                <p className="text-xl font-bold text-cyber-green">
                  {currentResults.frames_processed}
                </p>
              </div>
            )}
            {currentResults.processing_time && (
              <div className="text-center">
                <p className="text-sm text-gray-300">Processing Time</p>
                <p className="text-xl font-bold text-cyber-blue">
                  {currentResults.processing_time.toFixed(1)}s
                </p>
              </div>
            )}
            {currentResults.performance_info && (
              <div className="text-center">
                <p className="text-sm text-gray-300">Optimizations</p>
                <p className="text-sm text-cyber-green">
                  ⚡ Fast Mode {currentResults.performance_info.frame_skip}x skip
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="text-center mb-8">
        <h1 className="text-4xl font-orbitron font-bold text-cyber-blue mb-2 animate-glow">
          PPE Detection System
        </h1>
        <p className="text-gray-400">AI-powered Personal Protective Equipment compliance monitoring</p>
      </div>

      {/* Tab Navigation */}
      <div className="flex space-x-2 mb-6">
        {[
          { id: 'video', label: 'Video Analysis', icon: FaVideo },
          { id: 'image', label: 'Image Analysis', icon: FaImage },
          { id: 'stream', label: 'Live Stream', icon: FaCamera }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center space-x-2 px-6 py-3 rounded-lg font-medium transition-all duration-300 ${
                activeTab === tab.id
                  ? 'bg-cyber-blue text-dark-bg shadow-lg shadow-cyber-blue/50'
                  : 'bg-dark-bg/60 text-gray-300 hover:bg-dark-bg/80 border border-gray-600'
              }`}
            >
              <Icon />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Error Display */}
      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-red-500/10 border border-red-500/30 text-red-400 p-4 rounded-lg flex items-center space-x-2"
        >
          <FaExclamationTriangle />
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="ml-auto text-red-400 hover:text-red-300"
          >
            <FaTimes />
          </button>
        </motion.div>
      )}

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.3 }}
        >
          {activeTab === 'video' && renderVideoTab()}
          {activeTab === 'image' && renderImageTab()}
          {activeTab === 'stream' && renderStreamTab()}
        </motion.div>
      </AnimatePresence>

      {/* Results */}
      {renderResults()}
    </motion.div>
  );
};

export default PPEDetection;
