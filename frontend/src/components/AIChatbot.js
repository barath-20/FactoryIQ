import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FaPaperPlane, FaRobot, FaUser, FaCog, FaChartBar, FaExclamationTriangle, FaBolt } from 'react-icons/fa';
import axios from 'axios';
import config from '../config';

const AIChatbot = () => {
  const [messages, setMessages] = useState([
    {
      id: 1,
      type: 'bot',
      content: 'Hello! I\'m your AI Manufacturing Assistant. I can help you with production insights, quality analysis, predictive maintenance, and operational optimization. How can I assist you today?',
      timestamp: new Date(),
      suggestions: [
        'Analyze current production efficiency',
        'Check quality metrics',
        'Predict maintenance needs',
        'Optimize production schedule'
      ]
    }
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const predefinedResponses = {
    'production': {
      content: 'Current production metrics show:\n\n📊 **Overall Equipment Effectiveness (OEE)**: 89.2% (+1.8%)\n🏭 **Throughput**: 145 units/hour\n⏱️ **Cycle Time**: 24.3 seconds\n🎯 **Target Achievement**: 102.4%\n\nRecommendation: Line 3 is performing exceptionally well. Consider replicating its setup on other lines.',
      type: 'analysis'
    },
    'quality': {
      content: 'Fetching real-time quality analysis...',
      type: 'quality'
    },
    'maintenance': {
      content: 'Predictive maintenance insights:\n\n🔧 **Upcoming Maintenance**:\n• Conveyor Belt #3: 72 hours\n• Paint Booth Filter: 5 days\n• Robotic Arm #7: 2 weeks\n\n📈 **Health Scores**:\n• Critical Systems: 94%\n• Secondary Systems: 87%\n\n💡 Proactive maintenance could prevent 3 potential breakdowns this month.',
      type: 'maintenance'
    },
    'schedule': {
      content: 'Production schedule optimization:\n\n📅 **Current Schedule Efficiency**: 91.3%\n⚡ **Bottleneck**: Paint Station (18 min cycle)\n🔄 **Suggested Rebalancing**:\n\n1. Shift 15% capacity from Line 1 to Line 2\n2. Implement parallel painting process\n3. Adjust break schedules for peak efficiency\n\n💰 Potential savings: $12,000/week',
      type: 'optimization'
    }
  };

  const fetchRealQualityData = async (message = '') => {
    try {
      // Fetch real statistics from backend
      const statsResponse = await axios.get(`${config.API_URL}/detection-statistics`);
      const historyResponse = await axios.get(`${config.API_URL}/detection-history?limit=5`);

      if (statsResponse.data.success && historyResponse.data.success) {
        const stats = statsResponse.data.statistics;
        const history = historyResponse.data.results;

        // Calculate quality metrics from real data
        const totalDefects = stats.total_defects || 0;
        const totalAnalyses = stats.total_analyses || 1;
        const avgDefectsPerAnalysis = (totalDefects / totalAnalyses).toFixed(1);

        // Calculate realistic quality score (assuming good quality has <50 defects per analysis)
        const qualityScore = Math.max(0, Math.min(100, 100 - (avgDefectsPerAnalysis / 50 * 100))).toFixed(1);
        const defectRate = ((totalDefects / (stats.total_frames || totalDefects)) * 100).toFixed(2);
        const estimatedReworkCost = (totalDefects * 7.5).toFixed(0); // $7.50 per defect estimate

        // Analyze defect data from recent history
        let mostCommonDefect = 'scratches';
        let defectCounts = {};
        let specificDefectInfo = '';

        if (history.length > 0) {
          history.forEach(record => {
            if (record.detection_summary && record.detection_summary.defect_counts) {
              Object.entries(record.detection_summary.defect_counts).forEach(([defect, count]) => {
                defectCounts[defect] = (defectCounts[defect] || 0) + count;
              });
            }
          });

          if (Object.keys(defectCounts).length > 0) {
            mostCommonDefect = Object.entries(defectCounts).reduce((a, b) =>
              defectCounts[a[0]] > defectCounts[b[0]] ? a : b
            )[0];
          }
        }

        // Check if user asked about a specific defect type
        const lowerMessage = message.toLowerCase();
        if (lowerMessage.includes('scratch')) {
          const scratchCount = defectCounts['scratch'] || 0;
          specificDefectInfo = `\n\n🔍 **SCRATCH ANALYSIS**:\n• Total scratches detected: ${scratchCount}\n• Scratches in last analysis: ${history[0]?.detection_summary?.defect_counts?.scratch || 0}\n• Percentage of total defects: ${((scratchCount / totalDefects) * 100).toFixed(1)}%`;
        } else if (lowerMessage.includes('dent')) {
          const dentCount = defectCounts['dent'] || 0;
          specificDefectInfo = `\n\n🔍 **DENT ANALYSIS**:\n• Total dents detected: ${dentCount}\n• Dents in last analysis: ${history[0]?.detection_summary?.defect_counts?.dent || 0}\n• Percentage of total defects: ${((dentCount / totalDefects) * 100).toFixed(1)}%`;
        }

        return {
          content: `📊 **REAL-TIME QUALITY ANALYSIS**\n\n✅ **Overall Quality Score**: ${qualityScore}%\n🔍 **Avg Defects per Analysis**: ${avgDefectsPerAnalysis}\n💰 **Estimated Rework Cost**: $${estimatedReworkCost}\n📈 **Total Analyses Completed**: ${totalAnalyses}\n🎯 **Total Defects Detected**: ${totalDefects}\n📋 **Frames Processed**: ${stats.total_frames || 0}\n\n⚠️ **PRIORITY ALERT**: Most frequent defect is "${mostCommonDefect}"\n💡 **Recommendation**: Focus on process optimization for ${mostCommonDefect} reduction`,
          type: 'quality'
        };
      }
    } catch (error) {
      console.error('Failed to fetch real quality data:', error);
    }

    // Fallback to default response if API fails
    return predefinedResponses.quality;
  };

  const getAIResponse = async (message) => {
    try {
      // Call the real RAG backend with GPT-3.5 turbo and Qdrant
      const response = await axios.post(`${config.API_URL}/rag-chat`, {
        query: message
      });

      if (response.data.success) {
        return {
          content: response.data.response,
          type: 'rag'
        };
      } else {
        throw new Error('RAG response failed');
      }
    } catch (error) {
      console.error('RAG API call failed:', error);

      // Fallback to enhanced local responses if RAG fails
      const lowerMessage = message.toLowerCase();

      if (lowerMessage.includes('production') || lowerMessage.includes('efficiency') || lowerMessage.includes('oee')) {
        return predefinedResponses.production;
      } else if (lowerMessage.includes('quality') || lowerMessage.includes('defect') || lowerMessage.includes('inspection') ||
        lowerMessage.includes('scratch') || lowerMessage.includes('dent') || lowerMessage.includes('dirt') ||
        lowerMessage.includes('broken glass') || lowerMessage.includes('water marks') || lowerMessage.includes('runs') ||
        lowerMessage.includes('last check') || lowerMessage.includes('recent detection') || lowerMessage.includes('analysis')) {
        return await fetchRealQualityData(message);
      } else if (lowerMessage.includes('maintenance') || lowerMessage.includes('repair') || lowerMessage.includes('breakdown')) {
        return predefinedResponses.maintenance;
      } else if (lowerMessage.includes('schedule') || lowerMessage.includes('optimize') || lowerMessage.includes('planning')) {
        return predefinedResponses.schedule;
      } else {
        return {
          content: `I understand you're asking about "${message}". Here are some areas I can help with:\n\n🏭 **Production Analysis** - Real-time efficiency metrics\n🔍 **Quality Control** - Defect detection and analysis\n🔧 **Predictive Maintenance** - Equipment health monitoring\n📊 **Process Optimization** - Schedule and workflow improvements\n\nCould you be more specific about what you'd like to know?`,
          type: 'general'
        };
      }
    }
  };

  const handleSendMessage = async () => {
    if (!inputMessage.trim()) return;

    const userMessage = {
      id: Date.now(),
      type: 'user',
      content: inputMessage,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputMessage('');
    setIsTyping(true);

    // Get AI response (may be async for real data)
    setTimeout(async () => {
      const aiResponse = await getAIResponse(inputMessage);
      const botMessage = {
        id: Date.now() + 1,
        type: 'bot',
        content: aiResponse.content,
        timestamp: new Date(),
        responseType: aiResponse.type
      };

      setMessages(prev => [...prev, botMessage]);
      setIsTyping(false);
    }, 1500);
  };

  const handleSuggestionClick = (suggestion) => {
    setInputMessage(suggestion);
  };

  const formatMessage = (content) => {
    // Convert **bold** to styled spans
    let formatted = content.replace(/\*\*(.*?)\*\*/g, '<span class="font-bold text-cyber-blue">$1</span>');

    // Convert emojis and icons to styled spans
    formatted = formatted.replace(/✅/g, '<span class="text-green-400">✅</span>');
    formatted = formatted.replace(/🔍/g, '<span class="text-blue-400">🔍</span>');
    formatted = formatted.replace(/💰/g, '<span class="text-yellow-400">💰</span>');
    formatted = formatted.replace(/📊/g, '<span class="text-purple-400">📊</span>');
    formatted = formatted.replace(/📈/g, '<span class="text-green-400">📈</span>');
    formatted = formatted.replace(/📋/g, '<span class="text-gray-400">📋</span>');
    formatted = formatted.replace(/⚠️/g, '<span class="text-red-400">⚠️</span>');
    formatted = formatted.replace(/💡/g, '<span class="text-yellow-300">💡</span>');
    formatted = formatted.replace(/🎯/g, '<span class="text-cyan-400">🎯</span>');

    return formatted;
  };

  const getMessageIcon = (type, responseType) => {
    if (type === 'user') return <FaUser className="text-cyber-blue" />;

    switch (responseType) {
      case 'analysis': return <FaChartBar className="text-cyber-green" />;
      case 'quality': return <FaCog className="text-yellow-500" />;
      case 'maintenance': return <FaExclamationTriangle className="text-red-500" />;
      case 'optimization': return <FaBolt className="text-purple-500" />;
      default: return <FaRobot className="text-cyber-blue" />;
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="h-full flex flex-col"
    >
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-4xl font-orbitron font-bold text-cyber-blue mb-2 animate-glow">
          AI Manufacturing Assistant
        </h1>
        <p className="text-gray-400">Intelligent insights for production optimization</p>
      </div>

      {/* Chat Container */}
      <div className="flex-1 glass-morphism rounded-xl border border-cyber-blue/30 flex flex-col">
        {/* Messages Area */}
        <div className="flex-1 p-6 overflow-y-auto space-y-4 max-h-96">
          <AnimatePresence>
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`flex items-start space-x-3 max-w-3xl ${message.type === 'user' ? 'flex-row-reverse space-x-reverse' : ''}`}>
                  {/* Avatar */}
                  <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${message.type === 'user'
                    ? 'bg-cyber-blue/20 border border-cyber-blue/50'
                    : 'bg-dark-bg border border-cyber-green/50'
                    }`}>
                    {getMessageIcon(message.type, message.responseType)}
                  </div>

                  {/* Message Content */}
                  <div className={`flex flex-col ${message.type === 'user' ? 'items-end' : 'items-start'}`}>
                    <div className={`px-4 py-3 rounded-lg ${message.type === 'user'
                      ? 'bg-cyber-blue/20 border border-cyber-blue/50 text-white'
                      : 'bg-dark-bg/50 border border-cyber-green/30 text-gray-100'
                      }`}>
                      <div
                        className="whitespace-pre-line text-sm leading-relaxed"
                        dangerouslySetInnerHTML={{ __html: formatMessage(message.content) }}
                      />
                    </div>

                    <div className="text-xs text-gray-500 mt-1">
                      {message.timestamp.toLocaleTimeString()}
                    </div>

                    {/* Suggestions */}
                    {message.suggestions && (
                      <div className="flex flex-wrap gap-2 mt-3">
                        {message.suggestions.map((suggestion, index) => (
                          <button
                            key={index}
                            onClick={() => handleSuggestionClick(suggestion)}
                            className="px-3 py-1 text-xs bg-cyber-blue/10 border border-cyber-blue/30 rounded-full text-cyber-blue hover:bg-cyber-blue/20 transition-colors duration-200"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Typing Indicator */}
          {isTyping && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex justify-start"
            >
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-dark-bg border border-cyber-green/50 flex items-center justify-center">
                  <FaRobot className="text-cyber-green" />
                </div>
                <div className="bg-dark-bg/50 border border-cyber-green/30 rounded-lg px-4 py-3">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-cyber-green rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                    <div className="w-2 h-2 bg-cyber-green rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                    <div className="w-2 h-2 bg-cyber-green rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="border-t border-cyber-blue/30 p-4">
          <div className="flex space-x-4">
            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSendMessage()}
              placeholder="Ask about production, quality, maintenance, or optimization..."
              className="flex-1 bg-dark-bg/50 border border-cyber-blue/50 rounded-lg px-4 py-3 text-white placeholder-gray-400 focus:outline-none focus:border-cyber-blue transition-colors duration-200"
              disabled={isTyping}
            />
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleSendMessage}
              disabled={!inputMessage.trim() || isTyping}
              className="px-6 py-3 bg-gradient-to-r from-cyber-blue to-cyber-green text-dark-bg font-semibold rounded-lg hover:shadow-lg hover:shadow-cyber-blue/50 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
            >
              <FaPaperPlane />
              <span>Send</span>
            </motion.button>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Production Status', icon: FaChartBar, color: 'cyber-blue' },
          { label: 'Quality Report', icon: FaCog, color: 'cyber-green' },
          { label: 'Maintenance Alert', icon: FaExclamationTriangle, color: 'red-500' },
          { label: 'Optimize Schedule', icon: FaBolt, color: 'purple-500' }
        ].map((action, index) => (
          <motion.button
            key={action.label}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.1 }}
            onClick={() => setInputMessage(action.label)}
            className={`glass-morphism rounded-lg p-4 border border-${action.color}/30 hover:border-${action.color}/60 transition-all duration-300 text-center group`}
          >
            <action.icon className={`text-${action.color} text-2xl mx-auto mb-2 group-hover:scale-110 transition-transform duration-200`} />
            <p className="text-sm text-gray-300 group-hover:text-white transition-colors duration-200">
              {action.label}
            </p>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
};

export default AIChatbot;