import React from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  FaHome, 
  FaSearch, 
  FaShieldAlt, 
  FaChartLine, 
  FaRobot,
  FaCog,
  FaCamera
} from 'react-icons/fa';

const Sidebar = () => {
  const menuItems = [
    { path: '/dashboard', icon: FaHome, label: 'Dashboard Overview' },
    { path: '/quality', icon: FaSearch, label: 'Quality Checking' },
    { path: '/safety', icon: FaShieldAlt, label: 'Safety Monitoring' },
    // PPE Detection route remains available directly at /ppe-detection, but is hidden from sidebar
    { path: '/insights', icon: FaChartLine, label: 'Price Insights' },
    { path: '/chatbot', icon: FaRobot, label: 'AI Assistant' },
  ];

  return (
    <motion.div 
      initial={{ x: -300 }}
      animate={{ x: 0 }}
      transition={{ duration: 0.5 }}
      className="fixed left-0 top-0 h-full w-64 bg-card-bg glass-morphism border-r border-cyber-blue/30 z-50"
    >
      {/* Logo Section */}
      <div className="p-6 border-b border-cyber-blue/30">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="flex items-center space-x-3"
        >
          <div className="w-10 h-10 bg-gradient-to-r from-cyber-blue to-cyber-green rounded-lg flex items-center justify-center">
            <FaCog className="text-dark-bg text-xl animate-spin" style={{ animationDuration: '3s' }} />
          </div>
          <div>
            <h1 className="text-xl font-orbitron font-bold text-cyber-blue">FactoryIQ</h1>
            <p className="text-xs text-gray-400">Smart Manufacturing</p>
          </div>
        </motion.div>
      </div>

      {/* Navigation Menu */}
      <nav className="mt-6 px-4">
        {menuItems.map((item, index) => (
          <motion.div
            key={item.path}
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 * (index + 1) }}
          >
            <NavLink
              to={item.path}
              className={({ isActive }) =>
                `flex items-center space-x-3 px-4 py-3 mb-2 rounded-lg transition-all duration-300 group ${
                  isActive
                    ? 'bg-gradient-to-r from-cyber-blue/20 to-cyber-green/20 border border-cyber-blue/50 text-cyber-blue'
                    : 'hover:bg-glass-bg hover:border hover:border-cyber-blue/30 text-gray-300 hover:text-white'
                }`
              }
            >
              <item.icon className="text-lg group-hover:animate-pulse" />
              <span className="font-medium">{item.label}</span>
              <div className="ml-auto w-2 h-2 bg-cyber-green rounded-full opacity-0 group-hover:opacity-100 transition-opacity animate-pulse" />
            </NavLink>
          </motion.div>
        ))}
      </nav>

      {/* Status Indicator */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8 }}
        className="absolute bottom-6 left-4 right-4"
      >
        <div className="glass-morphism rounded-lg p-4 border border-cyber-green/30">
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 bg-cyber-green rounded-full animate-pulse" />
            <span className="text-sm text-cyber-green font-medium">System Online</span>
          </div>
          <p className="text-xs text-gray-400 mt-1">All systems operational</p>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default Sidebar;