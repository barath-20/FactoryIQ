import os
from datetime import datetime
from typing import Dict, List, Optional, Any
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import ConnectionFailure
import logging
from urllib.parse import quote_plus

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class MongoDB:
    client: Optional[AsyncIOMotorClient] = None
    database = None

# MongoDB connection
mongodb = MongoDB()

async def connect_to_mongo():
    """Create database connection"""
    try:
        mongodb_url = os.getenv("MONGODB_URL")
        database_name = os.getenv("MONGODB_DATABASE", "defect_detection")
        
        if not mongodb_url:
            logger.warning("MONGODB_URL not found in environment variables")
            return False
        
        # Alternative: Build URL with proper encoding if needed
        # username = quote_plus("Ajey")
        # password = quote_plus("Ajey@123")
        # mongodb_url = f"mongodb+srv://{username}:{password}@sairam.jmfidrf.mongodb.net/"
        
        logger.info(f"🔌 Attempting to connect to MongoDB...")
        logger.info(f"📍 Database: {database_name}")
        
        mongodb.client = AsyncIOMotorClient(mongodb_url)
        mongodb.database = mongodb.client[database_name]
        
        # Test the connection with timeout
        await mongodb.client.admin.command('ping')
        logger.info(f"✅ Successfully connected to MongoDB database: {database_name}")
        
        # Test database access
        collections = await mongodb.database.list_collection_names()
        logger.info(f"📂 Available collections: {collections}")
        
        return True
        
    except ConnectionFailure as e:
        logger.error(f"❌ MongoDB connection failed: {e}")
        return False
    except Exception as e:
        logger.error(f"❌ MongoDB connection error: {e}")
        logger.error(f"💡 Tip: Make sure your IP is whitelisted in MongoDB Atlas")
        return False

async def close_mongo_connection():
    """Close database connection"""
    if mongodb.client:
        mongodb.client.close()
        logger.info("🔌 MongoDB connection closed")

async def save_detection_result(
    video_filename: str,
    video_size: int,
    detection_counts: Dict[str, int],
    frames_processed: int,
    frames_data: List[Dict[str, Any]],
    processing_info: Dict[str, Any],
    session_id: Optional[str] = None
) -> Optional[str]:
    """
    Save detection results to MongoDB
    
    Args:
        video_filename: Name of the processed video file
        video_size: Size of video file in bytes
        detection_counts: Dictionary of defect types and their counts
        frames_processed: Total number of frames processed
        frames_data: List of frame detection data
        processing_info: Information about video processing (dimensions, scaling, etc.)
        session_id: Optional session identifier
    
    Returns:
        Document ID if successful, None if failed
    """
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            return None
            
        # Prepare document
        detection_document = {
            "timestamp": datetime.utcnow(),
            "session_id": session_id,
            "video_info": {
                "filename": video_filename,
                "size_bytes": video_size,
                "size_mb": round(video_size / (1024 * 1024), 2)
            },
            "detection_summary": {
                "total_defects": sum(detection_counts.values()),
                "defect_counts": detection_counts,
                "frames_processed": frames_processed,
                "frames_with_detections": len([f for f in frames_data if f.get("detections")])
            },
            "processing_info": processing_info,
            "frames_data": frames_data,
            "analysis_metadata": {
                "model_used": os.getenv("ROBOFLOW_MODEL_ID", "unknown"),
                "confidence_threshold": processing_info.get("confidence", 0.08),
                "iou_threshold": processing_info.get("iou", 0.5),
                "optimization_used": processing_info.get("optimization_used", False)
            }
        }
        
        # Insert document
        collection = mongodb.database.detection_results
        result = await collection.insert_one(detection_document)
        
        logger.info(f"✅ Detection result saved to MongoDB with ID: {result.inserted_id}")
        logger.info(f"📊 Summary: {sum(detection_counts.values())} defects in {frames_processed} frames")
        
        return str(result.inserted_id)
        
    except Exception as e:
        logger.error(f"❌ Failed to save detection result: {e}")
        return None

async def get_detection_history(limit: int = 10) -> List[Dict[str, Any]]:
    """
    Retrieve recent detection results
    
    Args:
        limit: Maximum number of results to return
    
    Returns:
        List of detection result documents
    """
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            raise Exception("Database not connected")
            
        collection = mongodb.database.detection_results
        cursor = collection.find(
            {},
            {
                "frames_data": 0  # Exclude large frames data for listing
            }
        ).sort("timestamp", -1).limit(limit)
        
        results = await cursor.to_list(length=limit)
        
        # Convert ObjectId and datetime objects to string for JSON serialization
        for result in results:
            if "_id" in result:
                result["_id"] = str(result["_id"])
            # Convert datetime objects to ISO format strings
            if "timestamp" in result and hasattr(result["timestamp"], "isoformat"):
                result["timestamp"] = result["timestamp"].isoformat()
            # Handle any other ObjectId fields
            for key, value in result.items():
                if hasattr(value, "__class__") and "ObjectId" in str(value.__class__):
                    result[key] = str(value)
            
        logger.info(f"✅ Retrieved {len(results)} detection history records")
        return results
        
    except Exception as e:
        logger.error(f"❌ Failed to retrieve detection history: {e}")
        raise e  # Re-raise to let the endpoint handle it

async def get_detection_by_id(detection_id: str) -> Optional[Dict[str, Any]]:
    """
    Retrieve a specific detection result by ID
    
    Args:
        detection_id: MongoDB document ID
    
    Returns:
        Detection result document or None if not found
    """
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            return None
            
        from bson import ObjectId
        collection = mongodb.database.detection_results
        result = await collection.find_one({"_id": ObjectId(detection_id)})
        
        if result:
            result["_id"] = str(result["_id"])
            
        return result
        
    except Exception as e:
        logger.error(f"❌ Failed to retrieve detection by ID: {e}")
        return None

async def get_detection_statistics() -> Dict[str, Any]:
    """
    Get overall detection statistics
    
    Returns:
        Dictionary with statistics
    """
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            return {}
            
        collection = mongodb.database.detection_results
        
        # Aggregate statistics
        pipeline = [
            {
                "$group": {
                    "_id": None,
                    "total_analyses": {"$sum": 1},
                    "total_defects": {"$sum": "$detection_summary.total_defects"},
                    "total_frames": {"$sum": "$detection_summary.frames_processed"},
                    "avg_defects_per_video": {"$avg": "$detection_summary.total_defects"}
                }
            }
        ]
        
        result = await collection.aggregate(pipeline).to_list(length=1)
        
        if result:
            stats = result[0]
            stats.pop("_id", None)  # Remove the _id field
            stats["avg_defects_per_video"] = round(stats.get("avg_defects_per_video", 0), 2)
            return stats
        
        return {
            "total_analyses": 0,
            "total_defects": 0,
            "total_frames": 0,
            "avg_defects_per_video": 0
        }
        
    except Exception as e:
        logger.error(f"❌ Failed to get detection statistics: {e}")
        return {}

async def save_ppe_detection_result(
    video_filename: str,
    video_size: int,
    ppe_counts: Dict[str, int],
    total_detections: int,
    frames_processed: int,
    video_info: Dict[str, Any],
    processing_info: Optional[Dict[str, Any]] = None
) -> Optional[str]:
    """Save PPE detection results to MongoDB"""
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            return None
            
        collection = mongodb.database.ppe_detection_results
        
        document = {
            "timestamp": datetime.utcnow(),
            "video_info": {
                "filename": video_filename,
                "size_bytes": video_size,
                "size_mb": round(video_size / (1024 * 1024), 2)
            },
            "ppe_summary": {
                "total_detections": total_detections,
                "ppe_counts": ppe_counts,
                "frames_processed": frames_processed,
                "detection_rate": total_detections / max(frames_processed, 1)
            },
            "video_metadata": video_info,
            "processing_info": processing_info or {},
            "analysis_metadata": {
                "analysis_type": "ppe_detection",
                "model_used": "yolov8_ppe"
            }
        }
        
        result = await collection.insert_one(document)
        logger.info(f"✅ PPE detection result saved with ID: {result.inserted_id}")
        return str(result.inserted_id)
        
    except Exception as e:
        logger.error(f"❌ Failed to save PPE detection result: {e}")
        return None


async def save_ppe_image_detection_result(
    image_data: str,
    detections: List[Dict[str, Any]],
    safety_score: float,
    compliance_status: str,
    processing_info: Optional[Dict[str, Any]] = None
) -> Optional[str]:
    """Save PPE Image Detection results to MongoDB"""
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            return None
            
        collection = mongodb.database.ppe_image_detection_results
        
        # Count detection types
        helmet_count = len([d for d in detections if d.get("class") == "helmet"])
        vest_count = len([d for d in detections if d.get("class") == "vest"])
        person_count = len([d for d in detections if d.get("class") == "person"])
        
        document = {
            "timestamp": datetime.utcnow(),
            "detection_summary": {
                "total_detections": len(detections),
                "helmet_detections": helmet_count,
                "vest_detections": vest_count,
                "person_detections": person_count,
                "safety_score": safety_score,
                "compliance_status": compliance_status,
                "compliance_rate": (helmet_count + vest_count) / max(person_count * 2, 1) * 100 if person_count > 0 else 0
            },
            "detection_data": {
                "detections": detections,
                "image_processed": bool(image_data)
            },
            "safety_analysis": {
                "is_compliant": compliance_status == "Compliant",
                "risk_level": "Low" if safety_score > 80 else "Medium" if safety_score > 60 else "High",
                "recommendations": [
                    "Ensure all workers wear helmets" if helmet_count < person_count else "Helmet compliance good",
                    "Ensure all workers wear safety vests" if vest_count < person_count else "Vest compliance good"
                ]
            },
            "processing_info": processing_info or {},
            "analysis_metadata": {
                "analysis_type": "ppe_image_detection",
                "model_used": "YOLOv8",
                "confidence_threshold": 0.5
            }
        }
        
        result = await collection.insert_one(document)
        logger.info(f"✅ PPE image detection result saved with ID: {result.inserted_id}")
        return str(result.inserted_id)
        
    except Exception as e:
        logger.error(f"❌ Failed to save PPE image detection result: {e}")
        return None


async def save_price_insights_result(
    forecast_horizon: int,
    safety_stock: float,
    model_config: Dict[str, Any],
    price_forecast: List[Dict[str, Any]],
    demand_forecast: List[Dict[str, Any]],
    recommendations: List[Dict[str, Any]],
    processing_info: Optional[Dict[str, Any]] = None
) -> Optional[str]:
    """Save Price Insights forecasting results to MongoDB"""
    try:
        if mongodb.database is None:
            logger.error("❌ MongoDB not connected")
            return None
            
        collection = mongodb.database.price_insights_results
        
        document = {
            "timestamp": datetime.utcnow(),
            "forecast_config": {
                "horizon_months": forecast_horizon,
                "safety_stock_rate": safety_stock,
                "model_configuration": model_config
            },
            "forecast_summary": {
                "price_points": len(price_forecast),
                "demand_points": len(demand_forecast),
                "recommendations_count": len(recommendations),
                "avg_predicted_price": sum(item.get("price", 0) for item in price_forecast) / max(len(price_forecast), 1),
                "avg_predicted_demand": sum(item.get("demand_pred", 0) for item in demand_forecast) / max(len(demand_forecast), 1),
                "increase_recommendations": len([r for r in recommendations if r.get("status") == "Increase"]),
                "reduce_recommendations": len([r for r in recommendations if r.get("status") == "Reduce"])
            },
            "forecast_data": {
                "price_forecast": price_forecast[-12:],  # Store last 12 months
                "demand_forecast": demand_forecast,
                "recommendations": recommendations
            },
            "processing_info": processing_info or {},
            "analysis_metadata": {
                "analysis_type": "price_insights",
                "models_used": model_config
            }
        }
        
        result = await collection.insert_one(document)
        logger.info(f"✅ Price insights result saved with ID: {result.inserted_id}")
        return str(result.inserted_id)
        
    except Exception as e:
        logger.error(f"❌ Failed to save price insights result: {e}")
        return None