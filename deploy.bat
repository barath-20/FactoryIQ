@echo off
echo 🚀 Deploying FactoryIQ to Main Branch...
echo.

echo ✅ Adding all files...
git add .

echo ✅ Committing changes...
git commit -m "🚀 Production Release: Complete FactoryIQ Smart Manufacturing Platform - AI Quality Checking, PPE Detection, Price Insights, RAG Chatbot - All optimizations implemented"

echo ✅ Pushing to main...
git push origin main

echo.
echo 🎉 Successfully deployed to main branch!
echo Your FactoryIQ platform is now live!
pause