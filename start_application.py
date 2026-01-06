#!/usr/bin/env python3
"""
Manufacturing Defect Detection System Startup Script
Starts both the FastAPI backend and React frontend
"""

import subprocess
import sys
import os
import time
import webbrowser
from pathlib import Path

def check_dependencies():
    """Check if required dependencies are installed"""
    print("🔍 Checking dependencies...")
    
    # Check Python dependencies
    try:
        import uvicorn
        import fastapi
        import cv2
        import inference
        print("✅ Python dependencies found")
    except ImportError as e:
        print(f"❌ Missing Python dependency: {e}")
        print("Run: pip install -r requirements.txt")
        return False
    
    # Check Node.js
    try:
        result = subprocess.run(['node', '--version'], capture_output=True, text=True)
        if result.returncode == 0:
            print(f"✅ Node.js found: {result.stdout.strip()}")
        else:
            print("❌ Node.js not found")
            return False
    except FileNotFoundError:
        print("❌ Node.js not found. Please install Node.js")
        return False
    
    return True

def start_backend():
    """Start the FastAPI backend server"""
    print("🚀 Starting FastAPI backend server...")
    
    backend_cmd = [
        sys.executable, "-m", "uvicorn", 
        "app.main:app", 
        "--host", "0.0.0.0", 
        "--port", "8000",
        "--reload"
    ]
    
    try:
        backend_process = subprocess.Popen(
            backend_cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )
        print("✅ Backend server starting on http://localhost:8000")
        return backend_process
    except Exception as e:
        print(f"❌ Failed to start backend: {e}")
        return None

def start_frontend():
    """Start the React frontend development server"""
    print("🎨 Starting React frontend server...")
    
    frontend_dir = Path("frontend")
    if not frontend_dir.exists():
        print("❌ Frontend directory not found")
        return None
    
    # Check if node_modules exists
    node_modules = frontend_dir / "node_modules"
    if not node_modules.exists():
        print("📦 Installing frontend dependencies...")
        install_cmd = ["npm", "install"]
        try:
            subprocess.run(install_cmd, cwd=frontend_dir, check=True, shell=(sys.platform == "win32"))
            print("✅ Frontend dependencies installed")
        except subprocess.CalledProcessError as e:
            print(f"❌ Failed to install dependencies: {e}")
            return None
    
    # Start the development server
    frontend_cmd = ["npm", "start"]
    try:
        frontend_process = subprocess.Popen(
            frontend_cmd,
            cwd=frontend_dir,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            shell=(sys.platform == "win32")
        )
        print("✅ Frontend server starting on http://localhost:3000")
        return frontend_process
    except Exception as e:
        print(f"❌ Failed to start frontend: {e}")
        return None

def wait_for_servers():
    """Wait for servers to be ready"""
    print("⏳ Waiting for servers to start...")
    time.sleep(10)  # Give servers time to start
    
    # Check backend health
    try:
        import requests
        response = requests.get("http://localhost:8000/health", timeout=5)
        if response.status_code == 200:
            print("✅ Backend server is ready")
        else:
            print("⚠️ Backend server may not be ready")
    except Exception:
        print("⚠️ Could not verify backend status")
    
    print("🌐 Opening application in browser...")
    webbrowser.open("http://localhost:3000")

def main():
    """Main startup function"""
    print("=" * 60)
    print("🏭 Manufacturing Defect Detection System")
    print("🤖 AI-Powered Quality Control Dashboard")
    print("=" * 60)
    
    # Check dependencies
    if not check_dependencies():
        print("\n❌ Dependency check failed. Please install missing dependencies.")
        sys.exit(1)
    
    # Start backend
    backend_process = start_backend()
    if not backend_process:
        print("\n❌ Failed to start backend server")
        sys.exit(1)
    
    # Wait a moment for backend to initialize
    time.sleep(3)
    
    # Start frontend
    frontend_process = start_frontend()
    if not frontend_process:
        print("\n❌ Failed to start frontend server")
        backend_process.terminate()
        sys.exit(1)
    
    # Wait for servers and open browser
    wait_for_servers()
    
    print("\n" + "=" * 60)
    print("🎉 Application started successfully!")
    print("📊 Backend API: http://localhost:8000")
    print("🖥️  Frontend UI: http://localhost:3000")
    print("📚 API Docs: http://localhost:8000/docs")
    print("=" * 60)
    print("\n💡 Features available:")
    print("   • Real-time defect detection")
    print("   • Manufacturing analytics dashboard")
    print("   • AI-powered insights")
    print("   • Quality control monitoring")
    print("   • Predictive maintenance alerts")
    print("\n⚠️  Press Ctrl+C to stop all servers")
    
    try:
        # Keep the script running
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n\n🛑 Shutting down servers...")
        backend_process.terminate()
        frontend_process.terminate()
        
        # Wait for processes to terminate
        backend_process.wait()
        frontend_process.wait()
        
        print("✅ All servers stopped successfully")
        print("👋 Thank you for using the Manufacturing Defect Detection System!")

if __name__ == "__main__":
    main()