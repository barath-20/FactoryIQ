import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-toastify';
import { CircularProgressbar, buildStyles } from 'react-circular-progressbar';
import 'react-circular-progressbar/dist/styles.css';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
    BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area
} from 'recharts';
import {
    FaShieldAlt, FaExclamationTriangle, FaHardHat, FaEye, FaUsers, FaFire,
    FaHeartbeat, FaThermometerHalf, FaBolt, FaWind, FaCheckCircle, FaTimesCircle,
    FaPlay, FaPause, FaCamera, FaAlarmClock, FaMapMarkerAlt, FaVideo, FaImage
} from 'react-icons/fa';
import PPEDetection from './PPEDetection';

const SafetyMonitoring = () => {
    const [isLive, setIsLive] = useState(true);
    const [selectedZone, setSelectedZone] = useState('all');
    // PPE detection panel is always visible on this page now

    const [safetyMetrics, setSafetyMetrics] = useState({
        overallSafetyScore: 94.2,
        incidentRate: 0.12,
        complianceRate: 98.7,
        ppeCompliance: 96.8,
        environmentalScore: 92.5,
        emergencyReadiness: 99.1
    });

    const [zones, setZones] = useState([
        {
            id: 1,
            name: 'Assembly Line A',
            status: 'safe',
            workers: 24,
            ppeCompliance: 98,
            temperature: 22.5,
            humidity: 45,
            noiseLevel: 68,
            lastIncident: '15 days ago'
        },
        {
            id: 2,
            name: 'Paint Booth',
            status: 'warning',
            workers: 8,
            ppeCompliance: 94,
            temperature: 26.8,
            humidity: 52,
            noiseLevel: 75,
            lastIncident: '3 days ago'
        },
        {
            id: 3,
            name: 'Welding Station',
            status: 'safe',
            workers: 12,
            ppeCompliance: 99,
            temperature: 24.1,
            humidity: 38,
            noiseLevel: 82,
            lastIncident: '28 days ago'
        },
        {
            id: 4,
            name: 'Quality Control',
            status: 'safe',
            workers: 6,
            ppeCompliance: 100,
            temperature: 21.2,
            humidity: 42,
            noiseLevel: 55,
            lastIncident: '45 days ago'
        }
    ]);

    const [incidents, setIncidents] = useState([
        {
            id: 1,
            type: 'minor',
            description: 'Worker slipped in Paint Booth - no injury',
            zone: 'Paint Booth',
            time: '2 hours ago',
            status: 'resolved',
            severity: 'low'
        },
        {
            id: 2,
            type: 'ppe',
            description: 'Missing safety goggles detected in Welding Station',
            zone: 'Welding Station',
            time: '4 hours ago',
            status: 'investigating',
            severity: 'medium'
        },
        {
            id: 3,
            type: 'environmental',
            description: 'Temperature spike in Assembly Line A',
            zone: 'Assembly Line A',
            time: '6 hours ago',
            status: 'resolved',
            severity: 'low'
        }
    ]);

    const safetyTrendData = [
        { date: '2024-01-01', incidents: 2, compliance: 96.5, score: 92.1 },
        { date: '2024-01-02', incidents: 1, compliance: 97.2, score: 93.8 },
        { date: '2024-01-03', incidents: 0, compliance: 98.1, score: 94.5 },
        { date: '2024-01-04', incidents: 1, compliance: 97.8, score: 94.2 },
        { date: '2024-01-05', incidents: 0, compliance: 98.5, score: 95.1 },
        { date: '2024-01-06', incidents: 1, compliance: 98.2, score: 94.7 },
        { date: '2024-01-07', incidents: 0, compliance: 98.7, score: 94.2 }
    ];

    const ppeComplianceData = [
        { equipment: 'Hard Hats', compliance: 99.2, color: '#00ff88' },
        { equipment: 'Safety Glasses', compliance: 96.8, color: '#00f5ff' },
        { equipment: 'Gloves', compliance: 98.5, color: '#ff6b6b' },
        { equipment: 'Steel Boots', compliance: 97.1, color: '#ffd700' },
        { equipment: 'High-Vis Vests', compliance: 99.8, color: '#ff69b4' }
    ];

    const environmentalData = [
        { time: '00:00', temperature: 21.5, humidity: 45, noise: 65, air_quality: 92 },
        { time: '04:00', temperature: 22.1, humidity: 43, noise: 68, air_quality: 94 },
        { time: '08:00', temperature: 24.2, humidity: 48, noise: 75, air_quality: 89 },
        { time: '12:00', temperature: 26.8, humidity: 52, noise: 78, air_quality: 87 },
        { time: '16:00', temperature: 25.3, humidity: 49, noise: 72, air_quality: 91 },
        { time: '20:00', temperature: 23.1, humidity: 46, noise: 67, air_quality: 93 }
    ];

    const kpiCards = [
        {
            title: 'Overall Safety Score',
            value: safetyMetrics.overallSafetyScore,
            unit: '%',
            icon: FaShieldAlt,
            color: 'cyber-green',
            target: 95,
            status: 'excellent'
        },
        {
            title: 'Incident Rate',
            value: safetyMetrics.incidentRate,
            unit: '/day',
            icon: FaExclamationTriangle,
            color: 'yellow-500',
            target: 0.2,
            status: 'good',
            inverse: true
        },
        {
            title: 'PPE Compliance',
            value: safetyMetrics.ppeCompliance,
            unit: '%',
            icon: FaHardHat,
            color: 'cyber-blue',
            target: 95,
            status: 'excellent'
        },
        {
            title: 'Emergency Readiness',
            value: safetyMetrics.emergencyReadiness,
            unit: '%',
            icon: FaHeartbeat,
            color: 'red-500',
            target: 98,
            status: 'excellent'
        }
    ];

    // Simulate real-time updates
    useEffect(() => {
        if (!isLive) return;

        const interval = setInterval(() => {
            setSafetyMetrics(prev => ({
                ...prev,
                overallSafetyScore: Math.max(90, Math.min(100, prev.overallSafetyScore + (Math.random() - 0.5) * 1)),
                incidentRate: Math.max(0, Math.min(1, prev.incidentRate + (Math.random() - 0.5) * 0.05)),
                ppeCompliance: Math.max(90, Math.min(100, prev.ppeCompliance + (Math.random() - 0.5) * 0.5))
            }));

            // Update zone data
            setZones(prev => prev.map(zone => ({
                ...zone,
                temperature: Math.max(18, Math.min(30, zone.temperature + (Math.random() - 0.5) * 2)),
                humidity: Math.max(30, Math.min(70, zone.humidity + (Math.random() - 0.5) * 5)),
                noiseLevel: Math.max(50, Math.min(90, zone.noiseLevel + (Math.random() - 0.5) * 3))
            })));
        }, 3000);

        return () => clearInterval(interval);
    }, [isLive]);

    const getStatusColor = (status) => {
        switch (status) {
            case 'safe': return 'cyber-green';
            case 'warning': return 'yellow-500';
            case 'danger': return 'red-500';
            default: return 'gray-500';
        }
    };

    const getStatusIcon = (status) => {
        switch (status) {
            case 'safe': return FaCheckCircle;
            case 'warning': return FaExclamationTriangle;
            case 'danger': return FaTimesCircle;
            default: return FaShieldAlt;
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="space-y-6"
        >
            {/* Header */}
            <div className="flex justify-between items-center mb-8">
                <div>
                    <h1 className="text-4xl font-orbitron font-bold text-cyber-blue mb-2 animate-glow">
                        Safety Monitoring & Compliance
                    </h1>
                    <p className="text-gray-400">Real-time workplace safety and environmental monitoring</p>
                </div>

                <div className="flex items-center space-x-4">
                    {/* PPE detection panel is always shown; keep camera button for aesthetics but disabled */}
                    <button
                        disabled
                        className={`flex items-center space-x-2 px-4 py-2 rounded-lg border transition-all duration-300 bg-cyber-blue/20 border-cyber-blue/50 text-cyber-blue opacity-60`}
                    >
                        <FaCamera />
                        <span>PPE Detection</span>
                    </button>

                    <button
                        onClick={() => setIsLive(!isLive)}
                        className={`flex items-center space-x-2 px-4 py-2 rounded-lg border transition-all duration-300 ${isLive
                                ? 'bg-cyber-green/20 border-cyber-green/50 text-cyber-green'
                                : 'bg-gray-600/20 border-gray-600/50 text-gray-400'
                            }`}
                    >
                        {isLive ? <FaPause /> : <FaPlay />}
                        <span>{isLive ? 'Live Monitoring' : 'Paused'}</span>
                    </button>

                    <select
                        value={selectedZone}
                        onChange={(e) => setSelectedZone(e.target.value)}
                        className="bg-dark-bg border border-cyber-blue/50 text-white px-4 py-2 rounded-lg focus:outline-none focus:border-cyber-blue"
                    >
                        <option value="all">All Zones</option>
                        {zones.map(zone => (
                            <option key={zone.id} value={zone.id}>{zone.name}</option>
                        ))}
                    </select>
                </div>
            </div>

            {/* PPE Detection Section - move to top */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="glass-morphism rounded-xl p-6 border border-cyber-blue/30 overflow-hidden"
            >
                <PPEDetection onDetectionResults={(data) => {
                    try {
                        console.log('PPE detection results (for dashboard KPIs):', data.counts);
                    } catch {}
                }} />
            </motion.div>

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
                        <div className="absolute inset-0 bg-gradient-to-br from-cyber-blue/5 to-transparent opacity-50" />

                        <div className="relative z-10">
                            <div className="flex items-center justify-between mb-4">
                                <div className={`p-3 rounded-lg bg-${kpi.color}/20`}>
                                    <kpi.icon className={`text-${kpi.color} text-xl`} />
                                </div>
                                <div className={`px-2 py-1 rounded-full text-xs font-medium ${kpi.status === 'excellent' ? 'bg-cyber-green/20 text-cyber-green' :
                                        kpi.status === 'good' ? 'bg-yellow-500/20 text-yellow-500' :
                                            'bg-red-500/20 text-red-500'
                                    }`}>
                                    {kpi.status.toUpperCase()}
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
                {/* Zone Status Overview */}
                <motion.div
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.2 }}
                    className="lg:col-span-2 glass-morphism rounded-xl p-6 border border-cyber-blue/30"
                >
                    <h3 className="text-xl font-semibold text-cyber-blue mb-4">Zone Safety Status</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {zones.map((zone) => {
                            const StatusIcon = getStatusIcon(zone.status);
                            return (
                                <motion.div
                                    key={zone.id}
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className={`p-4 rounded-lg border ${zone.status === 'safe' ? 'bg-cyber-green/10 border-cyber-green/30' :
                                            zone.status === 'warning' ? 'bg-yellow-500/10 border-yellow-500/30' :
                                                'bg-red-500/10 border-red-500/30'
                                        }`}
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="font-semibold text-white">{zone.name}</h4>
                                        <StatusIcon className={`text-${getStatusColor(zone.status)}`} />
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 text-sm">
                                        <div className="flex items-center space-x-2">
                                            <FaUsers className="text-gray-400" />
                                            <span className="text-gray-300">{zone.workers} workers</span>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                            <FaHardHat className="text-gray-400" />
                                            <span className="text-gray-300">{zone.ppeCompliance}% PPE</span>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                            <FaThermometerHalf className="text-gray-400" />
                                            <span className="text-gray-300">{zone.temperature.toFixed(1)}°C</span>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                            <FaWind className="text-gray-400" />
                                            <span className="text-gray-300">{zone.noiseLevel} dB</span>
                                        </div>
                                    </div>

                                    <div className="mt-3 pt-3 border-t border-gray-600">
                                        <p className="text-xs text-gray-400">
                                            Last incident: {zone.lastIncident}
                                        </p>
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                </motion.div>

                {/* Recent Incidents */}
                <motion.div
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.3 }}
                    className="glass-morphism rounded-xl p-6 border border-cyber-blue/30"
                >
                    <h3 className="text-xl font-semibold text-cyber-blue mb-4">Recent Incidents</h3>
                    <div className="space-y-3">
                        {incidents.map((incident) => (
                            <motion.div
                                key={incident.id}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={`p-3 rounded-lg border ${incident.severity === 'low' ? 'bg-cyber-green/10 border-cyber-green/30' :
                                        incident.severity === 'medium' ? 'bg-yellow-500/10 border-yellow-500/30' :
                                            'bg-red-500/10 border-red-500/30'
                                    }`}
                            >
                                <div className="flex items-start space-x-3">
                                    <div className={`mt-1 ${incident.severity === 'low' ? 'text-cyber-green' :
                                            incident.severity === 'medium' ? 'text-yellow-500' :
                                                'text-red-500'
                                        }`}>
                                        <FaExclamationTriangle />
                                    </div>
                                    <div className="flex-1">
                                        <p className="text-sm text-white mb-1">{incident.description}</p>
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs text-gray-400">{incident.zone}</span>
                                            <span className="text-xs text-gray-400">{incident.time}</span>
                                        </div>
                                        <div className={`inline-block px-2 py-1 rounded-full text-xs mt-2 ${incident.status === 'resolved' ? 'bg-cyber-green/20 text-cyber-green' :
                                                'bg-yellow-500/20 text-yellow-500'
                                            }`}>
                                            {incident.status}
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                </motion.div>

                {/* Safety Trends */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                    className="lg:col-span-2 glass-morphism rounded-xl p-6 border border-cyber-blue/30"
                >
                    <h3 className="text-xl font-semibold text-cyber-blue mb-4">Safety Trends</h3>
                    <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={safetyTrendData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#1a1a2e" />
                            <XAxis dataKey="date" stroke="#666" />
                            <YAxis stroke="#666" />
                            <Tooltip
                                contentStyle={{
                                    backgroundColor: 'rgba(26, 26, 46, 0.9)',
                                    border: '1px solid #00f5ff',
                                    borderRadius: '8px'
                                }}
                            />
                            <Legend />
                            <Line type="monotone" dataKey="score" stroke="#00ff88" strokeWidth={3} name="Safety Score" />
                            <Line type="monotone" dataKey="compliance" stroke="#00f5ff" strokeWidth={3} name="Compliance %" />
                            <Bar dataKey="incidents" fill="#ff6b6b" name="Daily Incidents" />
                        </LineChart>
                    </ResponsiveContainer>
                </motion.div>

                {/* PPE Compliance */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.5 }}
                    className="glass-morphism rounded-xl p-6 border border-cyber-blue/30"
                >
                    <h3 className="text-xl font-semibold text-cyber-blue mb-4">PPE Compliance</h3>
                    <div className="space-y-4">
                        {ppeComplianceData.map((item, index) => (
                            <div key={item.equipment} className="space-y-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-sm text-gray-300">{item.equipment}</span>
                                    <span className="text-sm font-medium text-white">{item.compliance}%</span>
                                </div>
                                <div className="w-full bg-gray-700 rounded-full h-2">
                                    <motion.div
                                        initial={{ width: 0 }}
                                        animate={{ width: `${item.compliance}%` }}
                                        transition={{ delay: index * 0.1, duration: 1 }}
                                        className="h-2 rounded-full"
                                        style={{ backgroundColor: item.color }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </motion.div>

                {/* Environmental Monitoring */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.6 }}
                    className="lg:col-span-3 glass-morphism rounded-xl p-6 border border-cyber-blue/30"
                >
                    <h3 className="text-xl font-semibold text-cyber-blue mb-4">Environmental Conditions</h3>
                    <ResponsiveContainer width="100%" height={250}>
                        <AreaChart data={environmentalData}>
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
                            <Area type="monotone" dataKey="temperature" stackId="1" stroke="#ff6b6b" fill="#ff6b6b" fillOpacity={0.6} name="Temperature (°C)" />
                            <Area type="monotone" dataKey="humidity" stackId="2" stroke="#00f5ff" fill="#00f5ff" fillOpacity={0.6} name="Humidity (%)" />
                            <Area type="monotone" dataKey="noise" stackId="3" stroke="#ffd700" fill="#ffd700" fillOpacity={0.6} name="Noise (dB)" />
                            <Area type="monotone" dataKey="air_quality" stackId="4" stroke="#00ff88" fill="#00ff88" fillOpacity={0.6} name="Air Quality" />
                        </AreaChart>
                    </ResponsiveContainer>
                </motion.div>
            </div>

            {/* Emergency Contacts */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.7 }}
                className="glass-morphism rounded-xl p-6 border border-cyber-blue/30"
            >
                <h3 className="text-xl font-semibold text-cyber-blue mb-4">Emergency Response</h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {[
                        { title: 'Emergency Services', number: '911', icon: FaHeartbeat, color: 'red-500' },
                        { title: 'Safety Manager', number: '(555) 123-4567', icon: FaShieldAlt, color: 'cyber-green' },
                        { title: 'Fire Department', number: '(555) 987-6543', icon: FaFire, color: 'red-500' },
                        { title: 'Medical Team', number: '(555) 456-7890', icon: FaHeartbeat, color: 'cyber-blue' }
                    ].map((contact, index) => (
                        <div key={contact.title} className={`p-4 rounded-lg border border-${contact.color}/30 bg-${contact.color}/10 text-center`}>
                            <contact.icon className={`text-${contact.color} text-2xl mx-auto mb-2`} />
                            <h4 className="text-white font-medium mb-1">{contact.title}</h4>
                            <p className={`text-${contact.color} font-bold`}>{contact.number}</p>
                        </div>
                    ))}
                </div>
            </motion.div>
        </motion.div>
    );
};

export default SafetyMonitoring;