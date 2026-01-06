import React, { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import Sidebar from './components/Sidebar';
// Removed ParticleBackground to avoid particles dependency issues
import LoadingSpinner from './components/LoadingSpinner';

// Lazy load components for better performance
const Dashboard = React.lazy(() => import('./components/EnhancedDashboard'));
const QualityChecking = React.lazy(() => import('./components/QualityChecking'));
const SafetyMonitoring = React.lazy(() => import('./components/SafetyMonitoring'));
const PPEDetection = React.lazy(() => import('./components/PPEDetection'));
const PriceInsights = React.lazy(() => import('./components/PriceInsights'));
const AIChatbot = React.lazy(() => import('./components/AIChatbot'));
const DetectionHistory = React.lazy(() => import('./components/DetectionHistory'));

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-dark-bg text-white relative">
        {/* Particle background removed for compatibility */}
        <div className="flex">
          <Sidebar />
          <main className="flex-1 ml-64 p-6 relative z-10">
            <Suspense fallback={<LoadingSpinner />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/quality" element={<QualityChecking />} />
                <Route path="/safety" element={<SafetyMonitoring />} />
                <Route path="/ppe-detection" element={<PPEDetection />} />
                <Route path="/insights" element={<PriceInsights />} />
                <Route path="/chatbot" element={<AIChatbot />} />
                <Route path="/detection-history" element={<DetectionHistory />} />
              </Routes>
            </Suspense>
          </main>
        </div>
        <ToastContainer
          position="top-right"
          autoClose={5000}
          hideProgressBar={false}
          newestOnTop={false}
          closeOnClick
          rtl={false}
          pauseOnFocusLoss
          draggable
          pauseOnHover
          theme="dark"
          toastStyle={{
            background: 'rgba(26, 26, 46, 0.9)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(0, 245, 255, 0.3)',
          }}
        />
      </div>
    </Router>
  );
}

export default App;