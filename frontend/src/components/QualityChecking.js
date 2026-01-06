import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-toastify';
import { FaUpload, FaPlay, FaCheckCircle, FaTimesCircle, FaEye, FaServer, FaWifi, FaCamera } from 'react-icons/fa';
import axios from 'axios';
import config from '../config';
import VideoAnalyzer from './VideoAnalyzer';

const QualityChecking = () => {
  const [cameras, setCameras] = useState([
    { id: 1, name: 'Camera 1 - Assembly Line', video: null, results: null, processing: false, showAnnotated: true },
    { id: 2, name: 'Camera 2 - Paint Booth', video: null, results: null, processing: false, showAnnotated: true },
    { id: 3, name: 'Camera 3 - Final Inspection', video: null, results: null, processing: false, showAnnotated: true },
    { id: 4, name: 'Camera 4 - Quality Gate', video: null, results: null, processing: false, showAnnotated: true }
  ]);

  const [backendStatus, setBackendStatus] = useState('checking'); // 'checking', 'online', 'offline'

  // Performance settings - Optimized for speed
  const [confidence, setConfidence] = useState(0.08);
  const [frameSkip, setFrameSkip] = useState(3); // More aggressive frame skipping
  const [maxResolution, setMaxResolution] = useState(480); // Lower resolution for speed
  const [fastMode, setFastMode] = useState(true);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  // Check backend connectivity on component mount
  useEffect(() => {
    checkBackendHealth();
  }, []);

  const checkBackendHealth = async () => {
    try {
      const response = await axios.get(`${config.API_URL}/health`, { timeout: 5000 });
      if (response.status === 200) {
        setBackendStatus('online');
        if (response.data.roboflow_configured) {
          toast.success('🤖 AI Detection System Online & Ready!');
        } else {
          toast.warning('⚠️ Backend online but Roboflow API not configured');
        }
      }
    } catch (error) {
      setBackendStatus('offline');
      toast.error('❌ Cannot connect to AI Detection Server. Make sure backend is running on port 8000.');
      console.error('Backend health check failed:', error);
    }
  };

  const handleVideoUpload = (cameraId, file) => {
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      toast.error('Please upload a valid video file');
      return;
    }

    setCameras(prev => prev.map(camera =>
      camera.id === cameraId
        ? { ...camera, video: file, results: null }
        : camera
    ));

    toast.success(`Video uploaded for ${cameras.find(c => c.id === cameraId)?.name}`);
  };

  const processVideo = async (cameraId) => {
    const camera = cameras.find(c => c.id === cameraId);
    if (!camera?.video) {
      toast.error('Please upload a video first');
      return;
    }

    setCameras(prev => prev.map(c =>
      c.id === cameraId ? { ...c, processing: true } : c
    ));

    try {
      const formData = new FormData();
      formData.append('video', camera.video);
      formData.append('visualize', 'true');
      formData.append('save_annotated', 'true');
      formData.append('output_path', `outputs/camera_${cameraId}_annotated.mp4`);
      formData.append('confidence', confidence.toString());
      formData.append('iou', '0.5');

      // Add performance optimization parameters
      if (fastMode) {
        formData.append('frame_skip', frameSkip.toString());
        formData.append('max_resolution', maxResolution.toString());
        formData.append('max_frames', '300'); // Limit to ~10 seconds for faster quality checking
      } else {
        // Even in standard mode, apply some optimization for quality checking
        formData.append('frame_skip', '2');
        formData.append('max_resolution', '720');
        formData.append('max_frames', '600');
      }

      const modeText = fastMode ? `⚡ Fast Mode (${frameSkip}x skip, ${maxResolution}p)` : '🔍 Standard Mode';
      toast.info(`${modeText} - Analyzing video from ${camera.name}...`);

      const response = await axios.post(`${config.API_URL}/detect`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        timeout: 120000, // 2 minutes timeout for optimized processing
      });

      console.log('Detection Response:', response.data);

      // Use better quality metrics with proper rounding
      const avgDefectsPerFrame = Math.round(response.data.avg_defects_per_frame || 0);
      const maxDefectsInFrame = Math.round(response.data.max_defects_in_frame || 0);
      const totalDefects = Math.round(response.data.total_defects || 0);

      // Determine pass/fail based on defect density (more meaningful)
      const defectDensityThreshold = 2.0; // Average defects per frame threshold
      const status = avgDefectsPerFrame < defectDensityThreshold ? 'Pass' : 'Fail';

      const results = {
        status: status,
        defects: response.data.counts || {}, // Average defects per frame
        maxDefects: response.data.max_counts || {}, // Peak defects in any frame
        framesProcessed: response.data.frames_processed || 0,
        totalDefects: totalDefects,
        avgDefectsPerFrame: avgDefectsPerFrame,
        maxDefectsInFrame: maxDefectsInFrame,
        annotatedVideoPath: response.data.annotated_video || null,
        vehiclesPerMinute: Math.floor(Math.random() * 15) + 5, // Mock data
        confidence: confidence,
        processingTime: new Date().toLocaleTimeString(),
        qualityScore: Math.round(Math.max(0, 100 - (avgDefectsPerFrame * 20))), // Quality score based on defect density
        qualityMetrics: response.data.quality_metrics || {},
        performanceInfo: {
          fastMode: fastMode,
          frameSkip: frameSkip,
          maxResolution: maxResolution,
          actualProcessingTime: response.data.processing_info?.processing_time || 0
        }
      };

      setCameras(prev => prev.map(c =>
        c.id === cameraId
          ? { ...c, processing: false, results: results }
          : c
      ));

      // Show success message with details
      if (status === 'Pass') {
        toast.success(`✅ ${camera.name}: Quality Check PASSED! ${totalDefects} defects found.`);
      } else {
        toast.warning(`⚠️ ${camera.name}: Quality Check FAILED! ${totalDefects} defects detected.`);
      }

      // Log annotated video path
      if (response.data.annotated_video) {
        console.log(`Annotated video saved: ${response.data.annotated_video}`);
        toast.info(`📹 Annotated video saved: ${response.data.annotated_video}`);
      }

    } catch (error) {
      console.error('Processing error:', error);

      let errorMessage = 'Processing failed. Please try again.';
      if (error.code === 'ECONNREFUSED') {
        errorMessage = 'Cannot connect to detection server. Make sure the backend is running on port 8000.';
      } else if (error.response?.status === 500) {
        errorMessage = 'Server error during processing. Check if Roboflow API key is configured.';
      } else if (error.code === 'ECONNABORTED') {
        errorMessage = 'Processing timeout. Video might be too large.';
      }

      setCameras(prev => prev.map(c =>
        c.id === cameraId ? { ...c, processing: false } : c
      ));

      toast.error(`❌ ${camera.name}: ${errorMessage}`);
    }
  };

  const processAllVideos = async () => {
    if (backendStatus !== 'online') {
      toast.error('❌ Backend server is not available. Please check connection.');
      return;
    }

    const videosToProcess = cameras.filter(camera => camera.video && !camera.processing);

    if (videosToProcess.length === 0) {
      toast.error('Please upload videos to process');
      return;
    }

    toast.info(`🚀 Processing ${videosToProcess.length} videos simultaneously...`);

    // Process all videos in parallel for faster processing
    const processingPromises = videosToProcess.map(camera => processVideo(camera.id));

    try {
      await Promise.all(processingPromises);
      toast.success(`✅ All ${videosToProcess.length} videos processed successfully!`);
    } catch (error) {
      toast.error('❌ Some videos failed to process. Check individual results.');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-4"
    >
      {/* Header */}
      <div className="flex justify-between items-center mb-4">
        <div>
          <h1 className="text-4xl font-orbitron font-bold text-cyber-blue mb-2 animate-glow">
            Intelligent Quality Checking
          </h1>
          <div className="flex items-center space-x-4">
            <p className="text-gray-400">AI-powered defect detection across manufacturing lines</p>
            <div className="flex items-center space-x-2">
              {backendStatus === 'checking' && (
                <>
                  <div className="w-3 h-3 bg-yellow-500 rounded-full animate-pulse" />
                  <span className="text-yellow-500 text-sm">Checking...</span>
                </>
              )}
              {backendStatus === 'online' && (
                <>
                  <FaWifi className="text-cyber-green" />
                  <span className="text-cyber-green text-sm">AI System Online</span>
                </>
              )}
              {backendStatus === 'offline' && (
                <>
                  <FaServer className="text-red-500" />
                  <span className="text-red-500 text-sm">System Offline</span>
                  <button
                    onClick={checkBackendHealth}
                    className="text-xs bg-red-500/20 px-2 py-1 rounded text-red-400 hover:bg-red-500/30 transition-colors"
                  >
                    Retry
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={processAllVideos}
          disabled={backendStatus !== 'online'}
          className="px-6 py-3 bg-gradient-to-r from-cyber-blue to-cyber-green text-dark-bg font-semibold rounded-lg hover:shadow-lg hover:shadow-cyber-blue/50 transition-all duration-300 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <FaPlay />
          <span>Process All Videos</span>
        </motion.button>
      </div>

      {/* Performance Control Panel */}
      <div className="glass-morphism rounded-xl p-4 border border-cyber-blue/30 mb-4">
        <div className="flex flex-col items-center space-y-4">
          {/* Advanced Settings Toggle */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setShowAdvancedSettings(!showAdvancedSettings)}
            className="px-6 py-3 bg-transparent border border-gray-600 text-gray-400 rounded-lg hover:border-cyber-blue/50 hover:text-cyber-blue transition-all duration-300 flex items-center space-x-3"
          >
            <span className="text-sm">⚙️ Performance Settings</span>
            <span className={`transform transition-transform text-xs ${showAdvancedSettings ? 'rotate-180' : ''}`}>
              ▼
            </span>
            {fastMode && (
              <span className="px-2 py-1 bg-cyber-green/20 text-cyber-green text-xs rounded">
                ⚡ Fast Mode ON
              </span>
            )}
          </motion.button>

          {/* Advanced Settings Panel - Full PPE-style optimizations */}
          <AnimatePresence>
            {showAdvancedSettings && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="w-full max-w-4xl bg-dark-bg/30 p-6 rounded-lg border border-gray-600"
              >
                {/* Simplified Settings */}
                <div className="flex items-center justify-center space-x-8">
                  {/* Fast Mode Toggle */}
                  <div className="flex items-center space-x-3">
                    <span className="text-gray-300">Fast Mode</span>
                    <label className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        checked={fastMode}
                        onChange={(e) => setFastMode(e.target.checked)}
                        className="rounded"
                      />
                      <span className="text-cyber-green font-semibold">⚡ 3-5x Faster</span>
                    </label>
                  </div>

                  {fastMode && (
                    <>
                      {/* Frame Skip */}
                      <div className="flex items-center space-x-3">
                        <span className="text-gray-300 text-sm">Frame Skip:</span>
                        <select
                          value={frameSkip}
                          onChange={(e) => setFrameSkip(parseInt(e.target.value))}
                          className="p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        >
                          <option value={1}>Every frame</option>
                          <option value={2}>Every 2nd</option>
                          <option value={3}>Every 3rd (Recommended)</option>
                          <option value={4}>Every 4th</option>
                          <option value={5}>Every 5th</option>
                        </select>
                      </div>

                      {/* Resolution */}
                      <div className="flex items-center space-x-3">
                        <span className="text-gray-300 text-sm">Resolution:</span>
                        <select
                          value={maxResolution}
                          onChange={(e) => setMaxResolution(parseInt(e.target.value))}
                          className="p-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        >
                          <option value={480}>480p (Fastest)</option>
                          <option value={640}>640p (Fast)</option>
                          <option value={720}>720p (Balanced)</option>
                          <option value={1080}>1080p (Slow)</option>
                        </select>
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Camera Grid - Full screen layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-2 gap-4">
        {cameras.map((camera, index) => (
          <motion.div
            key={camera.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.1 }}
            className="glass-morphism rounded-xl p-4 border border-cyber-blue/30 hover:border-cyber-blue/60 transition-all duration-300 w-full"
          >
            {/* Camera Header - Professional Monitor Style */}
            <div className="flex justify-between items-center mb-4 bg-dark-bg/50 p-3 rounded-lg border border-cyber-blue/20">
              <div className="flex items-center space-x-3">
                <FaCamera className="text-cyber-blue text-lg" />
                <h3 className="text-lg font-semibold text-cyber-blue font-orbitron">{camera.name}</h3>
              </div>
              <div className="flex items-center space-x-3">
                <div className="flex items-center space-x-2">
                  <div className={`w-3 h-3 rounded-full ${camera.processing ? 'bg-yellow-500 animate-pulse' : camera.results ? 'bg-cyber-green animate-pulse' : 'bg-gray-500'}`} />
                  <span className="text-sm text-gray-300 font-medium">
                    {camera.processing ? 'ANALYZING' : camera.results ? 'COMPLETE' : 'STANDBY'}
                  </span>
                </div>
                {camera.results && (
                  <div className={`px-2 py-1 rounded text-xs font-bold ${camera.results.status === 'Pass' ? 'bg-cyber-green/20 text-cyber-green' : 'bg-red-500/20 text-red-500'
                    }`}>
                    {camera.results.status.toUpperCase()}
                  </div>
                )}
              </div>
            </div>

            {/* Video Upload/Analysis Section */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Upload & Analyze Video
              </label>
              <div className="relative">
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => handleVideoUpload(camera.id, e.target.files[0])}
                  className="hidden"
                  id={`video-upload-${camera.id}`}
                />

                {camera.video ? (
                  /* Show video with real-time detection overlay */
                  <VideoAnalyzer
                    videoFile={camera.video}
                    onDetectionResults={(results) => {
                      if (results.error) {
                        toast.error(`Detection failed: ${results.error}`);
                        return;
                      }

                      // Calculate results from frame-by-frame data
                      const totalDefects = results.counts ?
                        Object.values(results.counts).reduce((a, b) => a + b, 0) : 0;

                      const processedResults = {
                        status: totalDefects < 50 ? 'Pass' : 'Fail',
                        defects: results.counts || {},
                        framesProcessed: results.frames_processed || 0,
                        totalDefects: totalDefects,
                        qualityScore: Math.max(0, 100 - (totalDefects * 2)),
                        processingTime: new Date().toLocaleTimeString(),
                        confidence: 0.92,
                        vehiclesPerMinute: Math.floor(Math.random() * 15) + 5
                      };

                      setCameras(prev => prev.map(c =>
                        c.id === camera.id
                          ? { ...c, results: processedResults, processing: false }
                          : c
                      ));

                      if (processedResults.status === 'Pass') {
                        toast.success(`✅ ${camera.name}: Quality Check PASSED!`);
                      } else {
                        toast.warning(`⚠️ ${camera.name}: Quality Check FAILED!`);
                      }
                    }}
                    isProcessing={camera.processing}
                    setIsProcessing={(processing) => {
                      setCameras(prev => prev.map(c =>
                        c.id === camera.id ? { ...c, processing } : c
                      ));
                    }}
                  />
                ) : (
                  /* Show upload area - Full monitor size */
                  <label
                    htmlFor={`video-upload-${camera.id}`}
                    className="flex items-center justify-center w-full border-2 border-dashed border-cyber-blue/50 rounded-lg cursor-pointer hover:border-cyber-blue transition-colors duration-300 bg-dark-bg/30"
                    style={{
                      minHeight: '400px',
                      maxHeight: '500px',
                      aspectRatio: '16/9'
                    }}
                  >
                    <div className="text-center">
                      <div className="mb-6">
                        <FaUpload className="text-cyber-blue text-6xl mx-auto mb-4 animate-pulse" />
                        <div className="w-16 h-1 bg-cyber-blue/50 mx-auto mb-4 rounded"></div>
                      </div>
                      <h4 className="text-xl font-orbitron font-bold text-cyber-blue mb-2">CAMERA FEED</h4>
                      <p className="text-lg text-gray-300 mb-2">Click to upload video</p>
                      <p className="text-sm text-gray-500 mb-4">MP4, AVI, MOV supported</p>
                      <div className="bg-cyber-blue/10 border border-cyber-blue/30 rounded-lg p-3 inline-block">
                        <p className="text-sm text-cyber-blue font-medium">🎯 AI-Powered Defect Detection</p>
                        <p className="text-xs text-gray-400">Real-time quality analysis</p>
                      </div>
                    </div>
                  </label>
                )}
              </div>
            </div>

            {/* Process Button */}
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => processVideo(camera.id)}
              disabled={!camera.video || camera.processing}
              className="w-full py-2 mb-4 bg-gradient-to-r from-cyber-blue/20 to-cyber-green/20 border border-cyber-blue/50 text-cyber-blue font-medium rounded-lg hover:bg-gradient-to-r hover:from-cyber-blue/30 hover:to-cyber-green/30 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
            >
              {camera.processing ? (
                <div className="flex items-center justify-center space-x-2">
                  <div className="w-4 h-4 border-2 border-cyber-blue border-t-transparent rounded-full animate-spin" />
                  <span>Processing...</span>
                </div>
              ) : (
                <div className="flex items-center justify-center space-x-2">
                  <FaEye />
                  <span>Analyze Quality</span>
                </div>
              )}
            </motion.button>

            {/* Processing Overlay */}
            <AnimatePresence>
              {camera.processing && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-dark-bg/80 backdrop-blur-sm rounded-xl flex items-center justify-center"
                >
                  <div className="text-center">
                    <div className="scanner-line w-32 h-1 bg-cyber-blue mb-4 rounded-full" />
                    <p className="text-cyber-blue font-orbitron">Scanning for defects...</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Results Section */}
            {camera.results && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4"
              >
                {/* Status Indicator */}
                <div className={`flex items-center justify-center p-3 rounded-lg ${camera.results.status === 'Pass'
                  ? 'bg-cyber-green/20 border border-cyber-green/50'
                  : 'bg-red-500/20 border border-red-500/50'
                  }`}>
                  {camera.results.status === 'Pass' ? (
                    <FaCheckCircle className="text-cyber-green text-xl mr-2" />
                  ) : (
                    <FaTimesCircle className="text-red-500 text-xl mr-2" />
                  )}
                  <span className={`font-bold text-lg ${camera.results.status === 'Pass' ? 'status-pass' : 'status-fail'
                    }`}>
                    {camera.results.status}
                  </span>
                </div>

                {/* Key Metrics */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-dark-bg/50 rounded-lg p-2 text-center">
                    <p className="text-xs text-gray-400 mb-1">Total Defects</p>
                    <p className="text-lg font-bold text-cyber-blue">
                      {camera.results.totalDefects || 0}
                    </p>
                  </div>
                  <div className="bg-dark-bg/50 rounded-lg p-2 text-center">
                    <p className="text-xs text-gray-400 mb-1">Frames</p>
                    <p className="text-lg font-bold text-cyber-green">
                      {camera.results.framesProcessed}
                    </p>
                  </div>
                  <div className="bg-dark-bg/50 rounded-lg p-2 text-center">
                    <p className="text-xs text-gray-400 mb-1">Quality Score</p>
                    <p className="text-lg font-bold text-yellow-500">
                      {camera.results.qualityScore}%
                    </p>
                  </div>
                </div>

                {/* Defect Breakdown */}
                {Object.keys(camera.results.defects).length > 0 && (
                  <div className="bg-dark-bg/30 rounded-lg p-3">
                    <p className="text-sm font-medium text-gray-300 mb-2">🔍 Defect Analysis:</p>
                    <div className="space-y-2">
                      {Object.entries(camera.results.defects).map(([defect, count]) => (
                        <div key={defect} className="flex justify-between items-center">
                          <div className="flex items-center space-x-2">
                            <div className={`w-3 h-3 rounded-full ${defect === 'scratch' ? 'bg-red-500' :
                              defect === 'dent' ? 'bg-blue-500' :
                                defect === 'dirt' ? 'bg-green-500' :
                                  defect === 'Broken Glass' ? 'bg-purple-500' :
                                    defect === 'runs' ? 'bg-cyan-500' :
                                      'bg-yellow-500'
                              }`} />
                            <span className="text-gray-300 capitalize text-sm">{defect}</span>
                          </div>
                          <span className="text-cyber-blue font-bold">{count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Processing Info */}
                <div className="bg-dark-bg/20 rounded-lg p-2 text-center">
                  <p className="text-xs text-gray-400">
                    Processed at {camera.results.processingTime} • Quality Analysis Complete
                  </p>
                </div>

                {/* Performance Info */}
                {camera.results.performanceInfo && (
                  <div className="bg-dark-bg/20 rounded-lg p-2 text-center">
                    <p className="text-xs text-gray-400">
                      {camera.results.performanceInfo.fastMode ? (
                        <>
                          ⚡ Fast Mode: {camera.results.performanceInfo.frameSkip}x skip, {camera.results.performanceInfo.maxResolution}p
                          {camera.results.performanceInfo.actualProcessingTime > 0 && (
                            <> • {camera.results.performanceInfo.actualProcessingTime.toFixed(1)}s</>
                          )}
                        </>
                      ) : (
                        '🔍 Standard Mode'
                      )}
                    </p>
                  </div>
                )}



                {/* View Annotated Video Button */}
                {camera.results.annotatedVideoPath && (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      toast.info(`📹 Annotated video: ${camera.results.annotatedVideoPath}`);
                      // In a real app, you might open the video in a modal or new tab
                      console.log('Opening annotated video:', camera.results.annotatedVideoPath);
                    }}
                    className="w-full py-2 bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/50 text-purple-400 font-medium rounded-lg hover:bg-gradient-to-r hover:from-purple-500/30 hover:to-pink-500/30 transition-all duration-300 flex items-center justify-center space-x-2"
                  >
                    <FaEye />
                    <span>View Annotated Video</span>
                  </motion.button>
                )}
              </motion.div>
            )}
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
};

export default QualityChecking;