"""
RAG (Retrieval-Augmented Generation) Service
Provides AI-powered chat functionality with knowledge base integration
"""

import os
import asyncio
from typing import Dict, List, Any, Optional
from datetime import datetime

try:
    import openai
    OPENAI_AVAILABLE = True
except ImportError:
    OPENAI_AVAILABLE = False
    openai = None

try:
    from qdrant_client import QdrantClient
    from qdrant_client.models import Distance, VectorParams, PointStruct
    QDRANT_AVAILABLE = True
except ImportError:
    QDRANT_AVAILABLE = False
    QdrantClient = None

try:
    from motor.motor_asyncio import AsyncIOMotorClient
    MOTOR_AVAILABLE = True
except ImportError:
    MOTOR_AVAILABLE = False
    AsyncIOMotorClient = None


class RAGService:
    def __init__(self):
        """Initialize RAG service with configuration from environment variables"""
        # Load .env from parent directory if not already loaded
        from dotenv import load_dotenv
        env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
        load_dotenv(env_path)
        
        self.openrouter_api_key = os.getenv("OPENROUTER_API_KEY")
        self.qdrant_url = os.getenv("QDRANT_URL", "http://localhost:6333")
        self.qdrant_api_key = os.getenv("QDRANT_API_KEY")
        self.collection_name = os.getenv("QDRANT_COLLECTION", "manufacturing_knowledge")
        self.model = os.getenv("RAG_MODEL", "openai/gpt-3.5-turbo")
        
        self.client = None
        self.qdrant_client = None
        self.initialized = False
        
        # Initialize clients if available
        self._initialize_clients()
    
    def _initialize_clients(self):
        """Initialize OpenAI and Qdrant clients"""
        try:
            # Debug: Print what we're getting from environment
            print(f"🔍 Debug - OpenRouter API Key present: {bool(self.openrouter_api_key)}")
            print(f"🔍 Debug - OpenAI available: {OPENAI_AVAILABLE}")
            
            # Initialize OpenAI client for OpenRouter
            if OPENAI_AVAILABLE and self.openrouter_api_key:
                self.client = openai.OpenAI(
                    base_url="https://openrouter.ai/api/v1",
                    api_key=self.openrouter_api_key,
                )
                print("✅ OpenRouter client initialized")
            else:
                if not OPENAI_AVAILABLE:
                    print("⚠️ OpenAI package not available")
                if not self.openrouter_api_key:
                    print("⚠️ OPENROUTER_API_KEY not found in environment")
            
            # Initialize Qdrant client
            if QDRANT_AVAILABLE and self.qdrant_url:
                if self.qdrant_api_key:
                    self.qdrant_client = QdrantClient(
                        url=self.qdrant_url,
                        api_key=self.qdrant_api_key
                    )
                else:
                    self.qdrant_client = QdrantClient(url=self.qdrant_url)
                print("✅ Qdrant client initialized")
            else:
                print("⚠️ Qdrant not configured or package not available")
                
        except Exception as e:
            print(f"⚠️ Failed to initialize RAG clients: {e}")
    
    async def initialize_knowledge_base(self):
        """Initialize the knowledge base collection in Qdrant"""
        if not self.qdrant_client:
            print("⚠️ Qdrant client not available, skipping knowledge base initialization")
            print("💡 To enable RAG features, install Qdrant and configure QDRANT_URL")
            self.initialized = False
            return True  # Don't block startup
        
        try:
            # Check if collection exists
            collections = await asyncio.to_thread(self.qdrant_client.get_collections)
            collection_names = [col.name for col in collections.collections]
            
            if self.collection_name not in collection_names:
                # Create collection with vector configuration
                await asyncio.to_thread(
                    self.qdrant_client.create_collection,
                    collection_name=self.collection_name,
                    vectors_config=VectorParams(size=1536, distance=Distance.COSINE)  # OpenAI embedding size
                )
                print(f"✅ Created Qdrant collection: {self.collection_name}")
                
                # Add some default manufacturing knowledge
                await self._add_default_knowledge()
            else:
                print(f"✅ Qdrant collection already exists: {self.collection_name}")
            
            self.initialized = True
            return True
            
        except Exception as e:
            print(f"⚠️ Failed to initialize knowledge base: {e}")
            print("💡 RAG features will be disabled. The main application will continue to work.")
            self.initialized = False
            return True  # Don't block startup
    
    async def _add_default_knowledge(self):
        """Add default manufacturing knowledge to the knowledge base"""
        default_knowledge = [
            {
                "text": "Manufacturing defect detection involves identifying scratches, dents, dirt, runs, water marks, and broken glass on products using computer vision and AI. The system processes video files and provides detailed frame-by-frame analysis with bounding box coordinates.",
                "metadata": {"category": "defect_detection", "source": "system"}
            },
            {
                "text": "PPE (Personal Protective Equipment) detection ensures workers wear safety helmets, masks, safety vests, and other protective gear in manufacturing environments. The system can analyze both video files and images, calculating safety scores and compliance status.",
                "metadata": {"category": "ppe_detection", "source": "system"}
            },
            {
                "text": "Price Insights provides demand forecasting and price prediction using machine learning models including Prophet and linear regression. It generates recommendations for inventory management with configurable safety stock levels.",
                "metadata": {"category": "price_insights", "source": "system"}
            },
            {
                "text": "Quality control in manufacturing involves systematic inspection of products to ensure they meet specified standards and requirements. The system stores all analysis results in MongoDB for historical tracking and trend analysis.",
                "metadata": {"category": "quality_control", "source": "system"}
            },
            {
                "text": "Safety monitoring includes tracking environmental conditions like temperature, humidity, noise levels, and ensuring compliance with safety protocols. PPE compliance is measured by detecting helmets, vests, and other protective equipment on personnel.",
                "metadata": {"category": "safety_monitoring", "source": "system"}
            },
            {
                "text": "The AI chatbot can answer questions about defect detection results, PPE compliance statistics, price forecasting data, and provide insights based on historical analysis stored in the database.",
                "metadata": {"category": "ai_assistant", "source": "system"}
            }
        ]
        
        for knowledge in default_knowledge:
            await self.store_knowledge(knowledge["text"], knowledge["metadata"])
    
    async def chat(self, query: str) -> str:
        """
        Process a chat query using RAG (Retrieval-Augmented Generation)
        
        Args:
            query: User's question or query
            
        Returns:
            AI-generated response based on knowledge base and query
        """
        if not self.client:
            return """I'm sorry, but the AI chat feature is not currently configured. 

To enable AI chat, you need to:
1. Get an API key from OpenRouter (https://openrouter.ai/)
2. Install the OpenAI package: pip install openai
3. Set OPENROUTER_API_KEY in your .env file

For now, I can help you with:
- Video defect detection
- PPE safety monitoring  
- Quality control analysis
- Manufacturing data insights

Please use the other features of FactoryIQ while the AI chat is being configured."""
        
        try:
            # Retrieve relevant knowledge (simplified - in production, use embeddings)
            context = await self._retrieve_context(query)
            
            # Create prompt with context
            system_prompt = f"""You are an AI assistant for FactoryIQ, an advanced smart manufacturing system. You specialize in:

🏭 CORE CAPABILITIES:
- Manufacturing defect detection (scratches, dents, dirt, runs, water marks, broken glass)
- PPE safety monitoring (helmets, masks, safety vests, protective equipment)
- Quality control and compliance monitoring
- Real-time video analysis and AI-powered insights
- Industrial safety protocols and best practices

📊 CURRENT SYSTEM CONTEXT:
{context}

🎯 RESPONSE GUIDELINES:
- Provide practical, actionable advice for manufacturing environments
- Reference specific FactoryIQ features when relevant
- Include safety considerations in your responses
- Use technical accuracy while remaining accessible
- Suggest specific actions users can take within the system

Please provide helpful, accurate answers based on the context and your expertise in manufacturing and industrial safety."""

            # Generate response using OpenRouter
            response = await asyncio.to_thread(
                self.client.chat.completions.create,
                model=self.model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": query}
                ],
                max_tokens=500,
                temperature=0.7
            )
            
            return response.choices[0].message.content
            
        except Exception as e:
            print(f"❌ RAG chat error: {e}")
            return f"I apologize, but I encountered an error processing your request: {str(e)}"
    
    async def _retrieve_context(self, query: str) -> str:
        """
        Retrieve relevant context from knowledge base and database
        """
        context_parts = []
        
        # Get context from Qdrant if available
        if self.qdrant_client:
            try:
                # In a full implementation, use proper embedding search
                # For now, return manufacturing context
                context_parts.append("Manufacturing AI System Context: FactoryIQ provides defect detection, PPE safety monitoring, and quality control.")
            except Exception as e:
                print(f"⚠️ Qdrant context retrieval error: {e}")
        
        # Get context from MongoDB database
        try:
            # Try to get database connection directly
            mongodb_url = os.getenv("MONGODB_URL")
            if mongodb_url and MOTOR_AVAILABLE:
                client = AsyncIOMotorClient(mongodb_url)
                database = client[os.getenv("MONGODB_DATABASE", "defect_detection")]
                
                # Get recent detection statistics for context
                detection_collection = database.detection_results
                recent_detections = await detection_collection.find({}).sort("timestamp", -1).limit(10).to_list(length=10)
                
                # Get PPE detection data
                ppe_collection = database.ppe_detection_results
                recent_ppe_video = await ppe_collection.find({}).sort("timestamp", -1).limit(5).to_list(length=5)
                
                ppe_image_collection = database.ppe_image_detection_results
                recent_ppe_image = await ppe_image_collection.find({}).sort("timestamp", -1).limit(5).to_list(length=5)
                
                # Get Price Insights data
                price_collection = database.price_insights_results
                recent_price_insights = await price_collection.find({}).sort("timestamp", -1).limit(5).to_list(length=5)
                
                if recent_detections:
                    total_detections = len(recent_detections)
                    defect_counts = {}
                    total_defects = 0
                    
                    # Aggregate defect counts from recent detections
                    for detection in recent_detections:
                        # Check for detection_summary.defect_counts (new format)
                        if "detection_summary" in detection and "defect_counts" in detection["detection_summary"]:
                            for defect_type, count in detection["detection_summary"]["defect_counts"].items():
                                defect_counts[defect_type] = defect_counts.get(defect_type, 0) + count
                                total_defects += count
                        # Also check for old format detection_counts (backward compatibility)
                        elif "detection_counts" in detection:
                            for defect_type, count in detection["detection_counts"].items():
                                defect_counts[defect_type] = defect_counts.get(defect_type, 0) + count
                                total_defects += count
                    
                    # Get overall statistics by direct database query
                    try:
                        total_analyses = await detection_collection.count_documents({})
                        pipeline = [
                            {"$group": {
                                "_id": None,
                                "total_defects": {"$sum": "$detection_summary.total_defects"},
                                "total_frames": {"$sum": "$detection_summary.frames_processed"}
                            }}
                        ]
                        stats_result = await detection_collection.aggregate(pipeline).to_list(length=1)
                        if stats_result:
                            stats = stats_result[0]
                            stats_context = f"CURRENT SYSTEM STATISTICS: Total analyses: {total_analyses}, Total defects found: {stats.get('total_defects', 0)}, Total frames processed: {stats.get('total_frames', 0)}. "
                            context_parts.append(stats_context)
                    except Exception as e:
                        print(f"Stats query error: {e}")
                        pass
                    
                    # Recent activity context
                    db_context = f"RECENT DETECTION ACTIVITY: {total_detections} recent analyses processed with {total_defects} total defects found. "
                    if defect_counts:
                        # Sort defects by frequency
                        sorted_defects = sorted(defect_counts.items(), key=lambda x: x[1], reverse=True)
                        most_common = sorted_defects[:3]  # Top 3 most common
                        defect_summary = ", ".join([f"{defect}: {count}" for defect, count in most_common])
                        db_context += f"Most frequent defect types: {defect_summary}. "
                    context_parts.append(db_context)
                
                # Add PPE detection context
                if recent_ppe_video or recent_ppe_image:
                    ppe_context = "PPE DETECTION ACTIVITY: "
                    
                    if recent_ppe_video:
                        total_ppe_video = len(recent_ppe_video)
                        total_ppe_detections = sum(item.get("ppe_summary", {}).get("total_detections", 0) for item in recent_ppe_video)
                        ppe_context += f"{total_ppe_video} recent PPE video analyses with {total_ppe_detections} total PPE detections. "
                    
                    if recent_ppe_image:
                        total_ppe_image = len(recent_ppe_image)
                        compliant_count = len([item for item in recent_ppe_image if item.get("safety_analysis", {}).get("is_compliant", False)])
                        avg_safety_score = sum(item.get("detection_summary", {}).get("safety_score", 0) for item in recent_ppe_image) / max(len(recent_ppe_image), 1)
                        ppe_context += f"{total_ppe_image} recent PPE image analyses, {compliant_count} compliant, average safety score: {avg_safety_score:.1f}%. "
                    
                    context_parts.append(ppe_context)
                
                # Add Price Insights context
                if recent_price_insights:
                    price_context = f"PRICE INSIGHTS ACTIVITY: {len(recent_price_insights)} recent forecasting analyses. "
                    
                    # Get latest forecast summary
                    latest_forecast = recent_price_insights[0] if recent_price_insights else None
                    if latest_forecast and "forecast_summary" in latest_forecast:
                        summary = latest_forecast["forecast_summary"]
                        price_context += f"Latest forecast: {summary.get('recommendations_count', 0)} recommendations, "
                        price_context += f"avg predicted price: ${summary.get('avg_predicted_price', 0):.2f}, "
                        price_context += f"avg predicted demand: {summary.get('avg_predicted_demand', 0):.0f} units. "
                        
                        increase_recs = summary.get('increase_recommendations', 0)
                        reduce_recs = summary.get('reduce_recommendations', 0)
                        price_context += f"Recommendations: {increase_recs} increase, {reduce_recs} reduce. "
                    
                    context_parts.append(price_context)
                
                # Get system capabilities
                stats_context = "SYSTEM CAPABILITIES: Video defect detection (scratches, dents, dirt, runs, water marks, broken glass), PPE detection (helmets, masks, safety vests), price forecasting and demand analysis, real-time monitoring, and quality analytics."
                context_parts.append(stats_context)
                
        except Exception as e:
            print(f"⚠️ Database context retrieval error: {e}")
            context_parts.append("Database context unavailable.")
        
        return " ".join(context_parts) if context_parts else "No additional context available."
    
    async def store_knowledge(self, text: str, metadata: Dict[str, Any] = None) -> bool:
        """
        Store knowledge in the vector database
        
        Args:
            text: Text content to store
            metadata: Additional metadata about the content
            
        Returns:
            True if successful, False otherwise
        """
        if not self.qdrant_client:
            print("⚠️ Qdrant client not available")
            return False
        
        try:
            # In a full implementation, you would:
            # 1. Generate embeddings for the text using OpenAI or similar
            # 2. Store the vector and metadata in Qdrant
            
            # For now, just store as a simple point (without proper embeddings)
            point_id = hash(text) % (2**31)  # Simple ID generation
            
            # Create a dummy vector (in production, use real embeddings)
            dummy_vector = [0.0] * 1536  # OpenAI embedding size
            
            point = PointStruct(
                id=point_id,
                vector=dummy_vector,
                payload={
                    "text": text,
                    "metadata": metadata or {},
                    "timestamp": datetime.utcnow().isoformat()
                }
            )
            
            await asyncio.to_thread(
                self.qdrant_client.upsert,
                collection_name=self.collection_name,
                points=[point]
            )
            
            print(f"✅ Stored knowledge: {text[:50]}...")
            return True
            
        except Exception as e:
            print(f"❌ Failed to store knowledge: {e}")
            return False
    
    def get_status(self) -> Dict[str, Any]:
        """Get the current status of the RAG service"""
        return {
            "initialized": self.initialized,
            "openrouter_available": bool(self.client),
            "qdrant_available": bool(self.qdrant_client),
            "collection_name": self.collection_name,
            "model": self.model
        }


# Create global instance
rag_service = RAGService()