import React, { useState, useEffect } from 'react';
import axios from 'axios';
import config from '../config';

const DetectionHistory = () => {
  const [history, setHistory] = useState([]);
  const [statistics, setStatistics] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch both history and statistics
      const [historyResponse, statsResponse] = await Promise.all([
        axios.get(`${config.API_URL}/detection-history?limit=20`),
        axios.get(`${config.API_URL}/detection-statistics`)
      ]);

      setHistory(historyResponse.data.results || []);
      setStatistics(statsResponse.data.statistics || {});
      setError(null);
    } catch (err) {
      console.error('Failed to fetch detection data:', err);
      setError('Failed to load detection history');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleString();
  };

  const formatFileSize = (bytes) => {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-dark-bg text-white p-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-center h-64">
            <div className="text-center">
              <div className="w-8 h-8 border-2 border-cyber-blue border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-cyber-blue">Loading detection history...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-dark-bg text-white p-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center">
            <div className="text-red-400 text-xl mb-4">❌ {error}</div>
            <button
              onClick={fetchData}
              className="px-4 py-2 bg-cyber-blue/20 border border-cyber-blue/50 text-cyber-blue rounded-lg hover:bg-cyber-blue/30 transition-all duration-300"
            >
              🔄 Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-dark-bg text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-cyber-blue mb-2">📊 Detection History</h1>
          <p className="text-gray-400">Manufacturing defect detection results and analytics</p>
        </div>

        {/* Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-dark-bg/60 border border-cyber-blue/30 rounded-lg p-4">
            <div className="text-cyber-blue text-2xl font-bold">{statistics.total_analyses || 0}</div>
            <div className="text-gray-400 text-sm">Total Analyses</div>
          </div>
          <div className="bg-dark-bg/60 border border-cyber-green/30 rounded-lg p-4">
            <div className="text-cyber-green text-2xl font-bold">{statistics.total_defects || 0}</div>
            <div className="text-gray-400 text-sm">Total Defects Found</div>
          </div>
          <div className="bg-dark-bg/60 border border-purple-400/30 rounded-lg p-4">
            <div className="text-purple-400 text-2xl font-bold">{statistics.total_frames || 0}</div>
            <div className="text-gray-400 text-sm">Frames Processed</div>
          </div>
          <div className="bg-dark-bg/60 border border-yellow-400/30 rounded-lg p-4">
            <div className="text-yellow-400 text-2xl font-bold">{statistics.avg_defects_per_video || 0}</div>
            <div className="text-gray-400 text-sm">Avg Defects/Video</div>
          </div>
        </div>

        {/* History Table */}
        <div className="bg-dark-bg/60 border border-gray-600 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-600">
            <h2 className="text-xl font-semibold text-white">Recent Analyses</h2>
          </div>

          {history.length === 0 ? (
            <div className="p-8 text-center text-gray-400">
              <div className="text-4xl mb-4">📹</div>
              <p>No detection results found</p>
              <p className="text-sm mt-2">Upload and analyze a video to see results here</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-800">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                      Video
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                      Defects Found
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                      Frames
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-300 uppercase tracking-wider">
                      Defect Types
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-700">
                  {history.map((result, index) => (
                    <tr key={result._id} className="hover:bg-gray-800/50 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div>
                          <div className="text-sm font-medium text-white">
                            {result.video_info?.filename || 'Unknown'}
                          </div>
                          <div className="text-sm text-gray-400">
                            {result.video_info?.size_mb ? `${result.video_info.size_mb} MB` : 'Unknown size'}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">
                        {formatDate(result.timestamp)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-cyber-green">
                          {result.detection_summary?.total_defects || 0}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">
                        {result.detection_summary?.frames_processed || 0}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(result.detection_summary?.defect_counts || {}).map(([type, count]) => (
                            <span
                              key={type}
                              className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-700 text-gray-300"
                            >
                              {type}: {count}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Refresh Button */}
        <div className="mt-6 text-center">
          <button
            onClick={fetchData}
            className="px-6 py-2 bg-cyber-blue/20 border border-cyber-blue/50 text-cyber-blue font-medium rounded-lg hover:bg-cyber-blue/30 transition-all duration-300"
          >
            🔄 Refresh Data
          </button>
        </div>
      </div>
    </div>
  );
};

export default DetectionHistory;