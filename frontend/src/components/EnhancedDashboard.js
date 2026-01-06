import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { CircularProgressbar, buildStyles } from 'react-circular-progressbar';
import 'react-circular-progressbar/dist/styles.css';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  BarChart, Bar, AreaChart, Area, PieChart, Pie, Cell
} from 'recharts';
import {
  FaIndustry, FaCog, FaExclamationTriangle, FaCheckCircle, FaUsers, FaDollarSign,
  FaBolt, FaEye, FaRobot, FaArrowUp, FaArrowDown, FaPlay, FaPause
} from 'react-icons/fa';
// Removed Factory3D import to avoid Three.js conflicts

const EnhancedDashboard = () => {
  const [isLive, setIsLive] = useState(true);
  const [selectedTimeRange, setSelectedTimeRange] = useState('24h');

  const [realTimeMetrics, setRealTimeMetrics] = useState({
    oee: 89.2,
    quality: 99.1,
    throughput: 145,
    defectRate: 0.8,
    energyEfficiency: 87.3,
    predictiveScore: 94.5
  });

  const [productionData, setProductionData] = useState([
    { time: '00:00', production: 120, target: 130, efficiency: 85 },
    { time: '04:00', production: 135, target: 130, efficiency: 88 },
    { time: '08:00', production: 150, target: 130, efficiency: 92 },
    { time: '12:00', production: 140, target: 130, efficiency: 89 },
    { time: '16:00', production: 145, target: 130, efficiency: 91 },
    { time: '20:00', production: 130, target: 130, efficiency: 87 }
  ]);

  const [qualityData, setQualityData] = useState([
    { station: 'Assembly', pass: 98.5, fail: 1.5 },
    { station: 'Paint', pass: 99.2, fail: 0.8 },
    { station: 'Inspection', pass: 99.8, fail: 0.2 },
    { station: 'Final QC', pass: 99.1, fail: 0.9 }
  ]);

  const [alerts, setAlerts] = useState([
    { id: 1, type: 'warning', message: 'Paint Booth #2 - Nozzle pressure low', time: '2 min ago', priority: 'medium' },
    { id: 2, type: 'info', message: 'Predictive maintenance scheduled for Line 3', time: '15 min ago', priority: 'low' },
    { id: 3, type: 'success', message: 'Quality target exceeded by 2.1%', time: '1 hour ago', priority: 'low' }
  ]);

  const kpiCards = [
    {
      title: 'Overall Equipment Effectiveness',
      value: realTimeMetrics.oee,
      unit: '%',
      change: 1.8,
      icon: FaIndustry,
      color: 'cyber-blue',
      target: 90
    },
    {
      title: 'Quality Score',
      value: realTimeMetrics.quality,
      unit: '%',
      change: 0.4,
      icon: FaCheckCircle,
      color: 'cyber-green',
      target: 99
    },
    {
      title: 'Throughput',
      value: realTimeMetrics.throughput,
      unit: '/hr',
      change: 3.2,
      icon: FaBolt,
      color: 'yellow-500',
      target: 150
    },
    {
      title: 'Defect Rate',
      value: realTimeMetrics.defectRate,
      unit: '%',
      change: -0.2,
      icon: FaEye,
      color: 'red-500',
      target: 1.0,
      inverse: true
    }
  ];

  // Simulate real-time updates
  useEffect(() => {
    if (!isLive) return;

    const interval = setInterval(() => {
      setRealTimeMetrics(prev => ({
        oee: Math.max(80, Math.min(95, prev.oee + (Math.random() - 0.5) * 2)),
        quality: Math.max(95, Math.min(100, prev.quality + (Math.random() - 0.5) * 0.5)),
        throughput: Math.max(120, Math.min(160, prev.throughput + (Math.random() - 0.5) * 10)),
        defectRate: Math.max(0.1, Math.min(2.0, prev.defectRate + (Math.random() - 0.5) * 0.2)),
        energyEfficiency: Math.max(80, Math.min(95, prev.energyEfficiency + (Math.random() - 0.5) * 1)),
        predictiveScore: Math.max(85, Math.min(98, prev.predictiveScore + (Math.random() - 0.5) * 1))
      }));

      // Update production data
      setProductionData(prev => {
        const newData = [...prev];
        const lastIndex = newData.length - 1;
        newData[lastIndex] = {
          ...newData[lastIndex],
          production: Math.max(100, Math.min(170, newData[lastIndex].production + (Math.random() - 0.5) * 15))
        };
        return newData;
      });
    }, 3000);

    return () => clearInterval(interval);
  }, [isLive]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-4xl font-orbitron font-bold text-cyber-blue mb-2 animate-glow">
            Manufacturing Command Center
          </h1>
          <p className="text-gray-400">Real-time production monitoring and AI-powered insights</p>
        </div>

        <div className="flex items-center space-x-4">
          <button
            onClick={() => setIsLive(!isLive)}
            className={`flex items-center space-x-2 px-4 py-2 rounded-lg border transition-all duration-300 ${isLive
                ? 'bg-cyber-green/20 border-cyber-green/50 text-cyber-green'
                : 'bg-gray-600/20 border-gray-600/50 text-gray-400'
              }`}
          >
            {isLive ? <FaPause /> : <FaPlay />}
            <span>{isLive ? 'Live' : 'Paused'}</span>
          </button>

          <select
            value={selectedTimeRange}
            onChange={(e) => setSelectedTimeRange(e.target.value)}
            className="bg-dark-bg border border-cyber-blue/50 text-white px-4 py-2 rounded-lg focus:outline-none focus:border-cyber-blue"
          >
            <option value="1h">Last Hour</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {kpiCards.map((kpi, index) => (
          <motion.div
            key={kpi.title}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.1 }}
            className="glass-morphism rounded-xl p-6 border border-cyber-blue/30 hover:border-cyber-blue/60 transition-all duration-300 relative overflow-hidden"
          >
            {/* Background Animation */}
            <div className="absolute inset-0 bg-gradient-to-br from-cyber-blue/5 to-transparent opacity-50" />

            <div className="relative z-10">
              <div className="flex items-center justify-between mb-4">
                <div className={`p-3 rounded-lg bg-${kpi.color}/20`}>
                  <kpi.icon className={`text-${kpi.color} text-xl`} />
                </div>
                <div className={`flex items-center space-x-1 ${(kpi.inverse ? kpi.change < 0 : kpi.change > 0) ? 'text-cyber-green' : 'text-red-500'
                  }`}>
                  {(kpi.inverse ? kpi.change < 0 : kpi.change > 0) ? <FaArrowUp /> : <FaArrowDown />}
                  <span className="text-sm font-medium">{Math.abs(kpi.change)}%</span>
                </div>
              </div>

              <h3 className="text-gray-400 text-sm mb-2">{kpi.title}</h3>
              <div className="flex items-end justify-between">
                <div>
                  <span className="text-3xl font-bold text-white">
                    {typeof kpi.value === 'number' ? kpi.value.toFixed(1) : kpi.value}
                  </span>
                  <span className="text-gray-400 ml-1">{kpi.unit}</span>
                </div>

                {/* Mini Progress Circle */}
                <div className="w-12 h-12">
                  <CircularProgressbar
                    value={kpi.inverse ? 100 - (kpi.value / kpi.target * 100) : (kpi.value / kpi.target * 100)}
                    styles={buildStyles({
                      pathColor: kpi.color === 'cyber-blue' ? '#00f5ff' :
                        kpi.color === 'cyber-green' ? '#00ff88' :
                          kpi.color === 'yellow-500' ? '#eab308' : '#ef4444',
                      trailColor: 'rgba(255,255,255,0.1)',
                      strokeLinecap: 'round'
                    })}
                  />
                </div>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Production Chart */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
          className="lg:col-span-2 glass-morphism rounded-xl p-6 border border-cyber-blue/30"
        >
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-xl font-semibold text-cyber-blue">Production Performance</h3>
            <div className="flex items-center space-x-2">
              <div className="w-3 h-3 bg-cyber-blue rounded-full animate-pulse" />
              <span className="text-sm text-gray-400">Live Data</span>
            </div>
          </div>

          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={productionData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1a1a2e" />
              <XAxis dataKey="time" stroke="#666" />
              <YAxis stroke="#666" />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(26, 26, 46, 0.9)',
                  border: '1px solid #00f5ff',
                  borderRadius: '8px'
                }}
              />
              <Legend />
              <Area type="monotone" dataKey="target" stroke="#666" fill="#666" fillOpacity={0.2} name="Target" />
              <Area type="monotone" dataKey="production" stroke="#00f5ff" fill="#00f5ff" fillOpacity={0.6} name="Actual Production" />
              <Line type="monotone" dataKey="efficiency" stroke="#00ff88" strokeWidth={3} name="Efficiency %" />
            </AreaChart>
          </ResponsiveContainer>
        </motion.div>

        {/* Alerts Panel */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.3 }}
          className="glass-morphism rounded-xl p-6 border border-cyber-blue/30"
        >
          <h3 className="text-xl font-semibold text-cyber-blue mb-4">System Alerts</h3>
          <div className="space-y-3">
            {alerts.map((alert) => (
              <motion.div
                key={alert.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-3 rounded-lg border ${alert.type === 'warning' ? 'bg-yellow-500/10 border-yellow-500/30' :
                    alert.type === 'info' ? 'bg-cyber-blue/10 border-cyber-blue/30' :
                      'bg-cyber-green/10 border-cyber-green/30'
                  }`}
              >
                <div className="flex items-start space-x-3">
                  <div className={`mt-1 ${alert.type === 'warning' ? 'text-yellow-500' :
                      alert.type === 'info' ? 'text-cyber-blue' :
                        'text-cyber-green'
                    }`}>
                    {alert.type === 'warning' ? <FaExclamationTriangle /> :
                      alert.type === 'info' ? <FaCog /> :
                        <FaCheckCircle />}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm text-white mb-1">{alert.message}</p>
                    <p className="text-xs text-gray-400">{alert.time}</p>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Quality Metrics */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="glass-morphism rounded-xl p-6 border border-cyber-blue/30"
        >
          <h3 className="text-xl font-semibold text-cyber-blue mb-4">Quality by Station</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={qualityData} layout="horizontal">
              <CartesianGrid strokeDasharray="3 3" stroke="#1a1a2e" />
              <XAxis type="number" stroke="#666" />
              <YAxis dataKey="station" type="category" stroke="#666" />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'rgba(26, 26, 46, 0.9)',
                  border: '1px solid #00f5ff',
                  borderRadius: '8px'
                }}
              />
              <Bar dataKey="pass" fill="#00ff88" name="Pass Rate %" />
            </BarChart>
          </ResponsiveContainer>
        </motion.div>

        {/* Factory Status Overview */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="lg:col-span-2 glass-morphism rounded-xl p-6 border border-cyber-blue/30"
        >
          <h3 className="text-xl font-semibold text-cyber-blue mb-4">Factory Floor Status</h3>
          <div className="h-80 bg-dark-bg/30 rounded-lg flex items-center justify-center">
            <div className="text-center">
              <FaIndustry className="text-cyber-blue text-6xl mx-auto mb-4 animate-pulse" />
              <h4 className="text-xl font-semibold text-white mb-2">Manufacturing Line Active</h4>
              <p className="text-gray-400">All systems operational</p>
              <div className="grid grid-cols-2 gap-4 mt-6">
                <div className="text-center">
                  <div className="w-4 h-4 bg-cyber-green rounded-full mx-auto mb-2 animate-pulse"></div>
                  <p className="text-sm text-gray-300">Assembly Line</p>
                </div>
                <div className="text-center">
                  <div className="w-4 h-4 bg-yellow-500 rounded-full mx-auto mb-2 animate-pulse"></div>
                  <p className="text-sm text-gray-300">Paint Booth</p>
                </div>
                <div className="text-center">
                  <div className="w-4 h-4 bg-cyber-green rounded-full mx-auto mb-2 animate-pulse"></div>
                  <p className="text-sm text-gray-300">Quality Control</p>
                </div>
                <div className="text-center">
                  <div className="w-4 h-4 bg-cyber-green rounded-full mx-auto mb-2 animate-pulse"></div>
                  <p className="text-sm text-gray-300">Packaging</p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Bottom Stats */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6 }}
        className="grid grid-cols-2 md:grid-cols-4 gap-6"
      >
        {[
          { label: 'Energy Efficiency', value: `${realTimeMetrics.energyEfficiency.toFixed(1)}%`, icon: FaBolt, color: 'yellow-500' },
          { label: 'Predictive Score', value: `${realTimeMetrics.predictiveScore.toFixed(1)}%`, icon: FaRobot, color: 'purple-500' },
          { label: 'Active Workers', value: '247', icon: FaUsers, color: 'cyber-green' },
          { label: 'Cost per Unit', value: '$24.38', icon: FaDollarSign, color: 'cyber-blue' }
        ].map((stat, index) => (
          <div key={stat.label} className="glass-morphism rounded-xl p-4 border border-cyber-blue/30 text-center">
            <stat.icon className={`text-${stat.color} text-2xl mx-auto mb-2`} />
            <p className="text-2xl font-bold text-white mb-1">{stat.value}</p>
            <p className="text-sm text-gray-400">{stat.label}</p>
          </div>
        ))}
      </motion.div>
    </motion.div>
  );
};

export default EnhancedDashboard;