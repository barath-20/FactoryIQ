import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import GaugeChart from 'react-gauge-chart';
import { FaIndustry, FaCheckCircle, FaExclamationTriangle, FaTrendingUp } from 'react-icons/fa';
import Factory3D from './Factory3D';

const Dashboard = () => {
  const [metrics, setMetrics] = useState({
    production: 85,
    quality: 92,
    safety: 88,
    efficiency: 76
  });

  const [realTimeData, setRealTimeData] = useState({
    vehiclesProduced: 1247,
    defectsDetected: 23,
    safetyIncidents: 2,
    uptime: 94.5
  });

  useEffect(() => {
    // Simulate real-time data updates
    const interval = setInterval(() => {
      setRealTimeData(prev => ({
        vehiclesProduced: prev.vehiclesProduced + Math.floor(Math.random() * 3),
        defectsDetected: prev.defectsDetected + (Math.random() > 0.9 ? 1 : 0),
        safetyIncidents: prev.safetyIncidents + (Math.random() > 0.95 ? 1 : 0),
        uptime: Math.max(90, Math.min(100, prev.uptime + (Math.random() - 0.5) * 2))
      }));
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const itemVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: {
      y: 0,
      opacity: 1,
      transition: {
        duration: 0.5
      }
    }
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {/* Header */}
      <motion.div variants={itemVariants} className="mb-8">
        <h1 className="text-4xl font-orbitron font-bold text-cyber-blue mb-2 animate-glow">
          Manufacturing Dashboard
        </h1>
        <p className="text-gray-400">Real-time factory intelligence and monitoring</p>
      </motion.div>

      {/* Key Metrics Cards */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {[
          { title: 'Vehicles Produced', value: realTimeData.vehiclesProduced, icon: FaIndustry, color: 'cyber-blue' },
          { title: 'Quality Score', value: `${metrics.quality}%`, icon: FaCheckCircle, color: 'cyber-green' },
          { title: 'Safety Incidents', value: realTimeData.safetyIncidents, icon: FaExclamationTriangle, color: 'red-500' },
          { title: 'Uptime', value: `${realTimeData.uptime.toFixed(1)}%`, icon: FaTrendingUp, color: 'cyber-blue' }
        ].map((metric, index) => (
          <motion.div
            key={metric.title}
            whileHover={{ scale: 1.05, y: -5 }}
            className="glass-morphism rounded-xl p-6 border border-cyber-blue/30 hover:border-cyber-blue/60 transition-all duration-300"
          >
            <div className="flex items-center justify-between mb-4">
              <metric.icon className={`text-2xl text-${metric.color}`} />
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
                className="w-2 h-2 bg-cyber-green rounded-full"
              />
            </div>
            <h3 className="text-gray-400 text-sm mb-2">{metric.title}</h3>
            <p className={`text-2xl font-bold text-${metric.color} font-orbitron`}>
              {metric.value}
            </p>
          </motion.div>
        ))}
      </motion.div>

      {/* Performance Gauges */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
          <h3 className="text-xl font-semibold mb-4 text-cyber-blue">Production Efficiency</h3>
          <div className="flex justify-center">
            <GaugeChart
              id="production-gauge"
              nrOfLevels={3}
              colors={['#ff073a', '#ffa500', '#39ff14']}
              arcWidth={0.3}
              percent={metrics.production / 100}
              textColor="#ffffff"
              needleColor="#00f5ff"
              needleBaseColor="#00f5ff"
            />
          </div>
        </div>

        <div className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
          <h3 className="text-xl font-semibold mb-4 text-cyber-blue">Quality Score</h3>
          <div className="flex justify-center">
            <GaugeChart
              id="quality-gauge"
              nrOfLevels={3}
              colors={['#ff073a', '#ffa500', '#39ff14']}
              arcWidth={0.3}
              percent={metrics.quality / 100}
              textColor="#ffffff"
              needleColor="#00f5ff"
              needleBaseColor="#00f5ff"
            />
          </div>
        </div>
      </motion.div>

      {/* 3D Factory Visualization */}
      <motion.div variants={itemVariants} className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold mb-4 text-cyber-blue">Factory Floor Simulation</h3>
        <div className="h-96 rounded-lg overflow-hidden bg-dark-bg/50">
          <Factory3D />
        </div>
      </motion.div>

      {/* Real-time Activity Feed */}
      <motion.div variants={itemVariants} className="glass-morphism rounded-xl p-6 border border-cyber-blue/30">
        <h3 className="text-xl font-semibold mb-4 text-cyber-blue">Live Activity Feed</h3>
        <div className="space-y-3 max-h-64 overflow-y-auto">
          {[
            { time: '14:32', message: 'Quality check completed on Line 3', status: 'success' },
            { time: '14:30', message: 'Safety alert resolved in Zone B', status: 'warning' },
            { time: '14:28', message: 'Production target achieved for shift 2', status: 'success' },
            { time: '14:25', message: 'Maintenance scheduled for Line 1', status: 'info' },
            { time: '14:22', message: 'New batch started on Line 4', status: 'info' }
          ].map((activity, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.1 }}
              className="flex items-center space-x-3 p-3 rounded-lg bg-dark-bg/30 border border-gray-700/50"
            >
              <div className={`w-2 h-2 rounded-full ${
                activity.status === 'success' ? 'bg-cyber-green' :
                activity.status === 'warning' ? 'bg-yellow-500' : 'bg-cyber-blue'
              } animate-pulse`} />
              <span className="text-gray-400 text-sm font-mono">{activity.time}</span>
              <span className="text-white">{activity.message}</span>
            </motion.div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
};

export default Dashboard;