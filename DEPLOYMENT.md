# AgroIntelligence Deployment Guide

This guide provides step-by-step instructions for deploying AgroIntelligence to production using Vercel (frontend) and Render (backend).

## Architecture Overview

- **Frontend**: Next.js application deployed on Vercel
- **Backend**: Express.js API deployed on Render
- **Python Science Service**: Python scripts for data analysis (runs on-demand or as background jobs)
- **Database**: MongoDB Atlas (cloud-hosted)

## Prerequisites

1. MongoDB Atlas account and cluster
2. Vercel account
3. Render account
4. Google AI Studio account (for Gemini API)
5. Google Cloud Console account (optional, for Google OAuth)
6. NASA Earthdata account (optional, for live data ingestion)

---

## Part 1: MongoDB Atlas Setup

### 1.1 Create MongoDB Atlas Cluster

1. Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. Create a free cluster (M0 or M2 for development, M10+ for production)
3. Choose a region close to your users (e.g., Singapore for Bangladesh)
4. Create a database user with read/write permissions
5. Whitelist IP addresses (or set to 0.0.0.0/0 for all IPs - recommended for serverless)

### 1.2 Get Connection String

1. In Atlas, go to Database → Connect
2. Choose "Connect your application"
3. Copy the connection string (SRV format)
4. Replace `<password>` with your actual password

**Example:**
```
mongodb+srv://agrointel_user:your_password@cluster0.xxxxx.mongodb.net/agrointelligence?retryWrites=true&w=majority
```

---

## Part 2: Backend Deployment on Render

### 2.1 Prepare Backend for Render

#### 2.1.1 Create `vercel.json` (Optional - for serverless functions)

Create `server/vercel.json`:
```json
{
  "version": 2,
  "builds": [
    {
      "src": "src/server.js",
      "use": "@vercel/node"
    }
  ],
  "routes": [
    {
      "src": "/(.*)",
      "dest": "/src/server.js"
    }
  ]
}
```

#### 2.1.2 Create `render.yaml` for Render

Create `server/render.yaml`:
```yaml
services:
  - type: web
    name: agrointelligence-api
    env: node
    plan: free
    buildCommand: npm install
    startCommand: node src/server.js
    envVars:
      - key: NODE_ENV
        value: production
      - key: PORT
        value: 10000
      - key: MONGODB_URI
        sync: false
      - key: JWT_SECRET
        generateValue: true
      - key: GEMINI_API_KEY
        sync: false
      - key: GOOGLE_CLIENT_ID
        sync: false
      - key: GOOGLE_CLIENT_SECRET
        sync: false
      - key: CORS_ORIGIN
        value: https://your-frontend.vercel.app
      - key: CLIENT_URL
        value: https://your-frontend.vercel.app
      - key: SMS_LIVE
        value: 0
      - key: SMS_OUTBOX_SCHEDULER_ENABLED
        value: 0
      - key: WEATHER_ALERT_SCHEDULER_ENABLED
        value: 0
      - key: MARKET_ALERT_SCHEDULER_ENABLED
        value: 0
```

### 2.2 Deploy to Render

#### Option A: Using Dashboard

1. Go to [Render](https://render.com)
2. Click "New +" → "Web Service"
3. Connect your GitHub repository
4. Configure:
   - **Name**: agrointelligence-api
   - **Branch**: main
   - **Root Directory**: server
   - **Runtime**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `node src/server.js`
5. Add Environment Variables (see below)
6. Click "Deploy Web Service"

#### Option B: Using `render.yaml`

1. Push the `render.yaml` file to your repository
2. Go to Render Dashboard → "New +" → "Blueprint"
3. Connect your repository
4. Render will detect the `render.yaml` file
5. Review and deploy

### 2.3 Render Environment Variables

Add these environment variables in Render:

**Required:**
- `MONGODB_URI` - Your MongoDB Atlas connection string
- `JWT_SECRET` - Generate a strong 32+ character random string
- `GEMINI_API_KEY` - Your Google Gemini API key

**Optional:**
- `GOOGLE_CLIENT_ID` - Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` - Google OAuth client secret
- `GOOGLE_CALLBACK_URL` - Set to `https://your-api.onrender.com/api/v1/auth/google/callback`
- `SMS_PROVIDER` - SMS provider (sslwireless, alpha_sms)
- `SMS_NET_BD_API_KEY` - Alpha SMS API key
- `SMS_NET_BD_SENDER_ID` - Alpha SMS sender ID
- `SMS_NET_BD_ENDPOINT` - Alpha SMS endpoint (default: https://api.sms.net.bd/sendsms)
- `SMS_LIVE` - Set to 0 for dry-run mode (recommended)
- `SMS_OUTBOX_ENCRYPTION_KEY` - Base64-encoded 32-byte AES-256-GCM key
- `MARKETPLACE_BUYER_PII_ENCRYPTION_KEY` - 64-hex-character AES-256-GCM key

**Scheduler Configuration (disable for initial deployment):**
- `SMS_OUTBOX_SCHEDULER_ENABLED=0`
- `WEATHER_ALERT_SCHEDULER_ENABLED=0`
- `MARKET_ALERT_SCHEDULER_ENABLED=0`

**Important:**
- `PORT` is automatically set by Render (don't set it manually)
- `NODE_ENV` should be `production`
- `CORS_ORIGIN` and `CLIENT_URL` should be your Vercel frontend URL

### 2.4 Verify Backend Deployment

1. After deployment, Render will provide a URL like `https://agrointelligence-api.onrender.com`
2. Test the health endpoint: `https://agrointelligence-api.onrender.com/api/v1/health`
3. Expected response:
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "agrointelligence-api",
    "version": "v1",
    "environment": "production",
    "database": {
      "connected": true,
      "state": "connected"
    }
  }
}
```

---

## Part 3: Frontend Deployment on Vercel

### 3.1 Prepare Frontend for Vercel

#### 3.1.1 Create `vercel.json` in Client Directory

Create `client/vercel.json`:
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": ".next",
  "framework": "nextjs",
  "regions": ["sin1"],
  "env": {
    "NEXT_PUBLIC_API_BASE_URL": "https://your-api.onrender.com/api/v1"
  }
}
```

#### 3.1.2 Update `.env.local`

In `client/.env.local`:
```
NEXT_PUBLIC_API_BASE_URL=https://your-api.onrender.com/api/v1
```

### 3.2 Deploy to Vercel

#### Option A: Using Vercel Dashboard

1. Go to [Vercel](https://vercel.com)
2. Click "Add New..." → "Project"
3. Import your GitHub repository
4. Configure:
   - **Framework Preset**: Next.js
   - **Root Directory**: client
   - **Build Command**: `npm run build` (auto-detected)
   - **Output Directory**: `.next` (auto-detected)
5. Add Environment Variables:
   - `NEXT_PUBLIC_API_BASE_URL` = `https://your-api.onrender.com/api/v1`
6. Click "Deploy"

#### Option B: Using Vercel CLI

```bash
# Install Vercel CLI
npm i -g vercel

# Navigate to client directory
cd client

# Login to Vercel
vercel login

# Deploy
vercel --prod
```

### 3.3 Vercel Environment Variables

Add this environment variable in Vercel:

**Required:**
- `NEXT_PUBLIC_API_BASE_URL` - Your Render backend URL with `/api/v1` suffix

**Example:**
```
NEXT_PUBLIC_API_BASE_URL=https://agrointelligence-api.onrender.com/api/v1
```

### 3.4 Verify Frontend Deployment

1. After deployment, Vercel will provide a URL like `https://agrointelligence.vercel.app`
2. Visit the URL and verify:
   - Homepage loads correctly
   - Navigation works
   - API calls succeed (check browser console for errors)

---

## Part 4: Python Science Service

The Python science service is used for:

- Climate statistical analysis
- Market price forecasting
- Crop management guide retrieval
- Farm environment reports

### 4.1 Deployment Options

#### Option A: Serverless Functions (Recommended)

Convert Python scripts to serverless functions using:
- **Vercel Python Serverless Functions** (if deploying on Vercel)
- **Render Python Web Service** (create a Flask/FastAPI wrapper)

#### Option B: Background Worker Service

Deploy as a separate Render service:
1. Create a Flask wrapper around the Python CLI
2. Deploy as a Render Web Service
3. Backend calls the Python service via HTTP

#### Option C: On-Demand Execution (Current Implementation)

The backend currently uses Python subprocess execution. For production:
1. Package Python dependencies
2. Use a serverless function or microservice
3. Replace subprocess calls with HTTP requests

### 4.2 Flask Wrapper Example

Create `server/science/server.py`:
```python
from flask import Flask, request, jsonify
from run import get_crop_management_guide, main
import sys
import json

app = Flask(__name__)

@app.route('/crop-guide', methods=['POST'])
def crop_guide():
    try:
        payload = request.json
        result = get_crop_management_guide(payload)
        return jsonify(result)
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5002)
```

Add to `requirements.txt`:
```
flask>=3.0,<4
gunicorn>=21.0,<23
```

---

## Part 5: Google OAuth Setup (Optional)

### 5.1 Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project
3. Go to APIs & Services → Credentials
4. Create OAuth 2.0 Client ID:
   - Application type: Web application
   - Authorized redirect URIs:
     - Local: `http://localhost:5001/api/v1/auth/google/callback`
     - Production: `https://your-api.onrender.com/api/v1/auth/google/callback`

### 5.2 Configure Environment Variables

Add to Render:
- `GOOGLE_CLIENT_ID` - From Google Cloud Console
- `GOOGLE_CLIENT_SECRET` - From Google Cloud Console
- `GOOGLE_CALLBACK_URL` - Production callback URL

---

## Part 6: SMS Configuration (Optional)

### 6.1 Alpha SMS (sms.net.bd)

1. Register at [sms.net.bd](https://sms.net.bd)
2. Get API key and sender ID
3. Whitelist your server IP in their panel

Add to Render:
- `SMS_PROVIDER=alpha_sms`
- `SMS_NET_BD_API_KEY=your_api_key`
- `SMS_NET_BD_SENDER_ID=your_sender_id`
- `SMS_NET_BD_ENDPOINT=https://api.sms.net.bd/sendsms`
- `SMS_LIVE=0` (keep 0 for dry-run testing)

### 6.2 Testing SMS

1. Set `SMS_LIVE_TEST_ENABLED=1`
2. Set `SMS_LIVE_TEST_ALLOWED_NUMBERS=8801XXXXXXXXX`
3. Send a test SMS
4. Monitor server logs for delivery status

---

## Part 7: Post-Deployment Checklist

### 7.1 Backend Verification

- [ ] Health endpoint returns 200 OK
- [ ] Database connection successful
- [ ] CORS configured correctly
- [ ] JWT authentication works
- [ ] Google OAuth (if configured) works
- [ ] Gemini AI assistant responds
- [ ] Marketplace functionality works
- [ ] Farm management works

### 7.2 Frontend Verification

- [ ] Homepage loads
- [ ] Login/registration works
- [ ] Dashboard loads
- [ ] API calls succeed
- [ ] Images load correctly
- [ ] Responsive design works

### 7.3 Security Verification

- [ ] Environment variables are not exposed
- [ ] JWT secret is strong
- [ ] Database credentials are secure
- [ ] API keys are not logged
- [ ] CORS allows only trusted origins
- [ ] Rate limiting is enabled

### 7.4 Performance Verification

- [ ] Page load time < 3 seconds
- [ ] API response time < 1 second
- [ ] Images are optimized
- [ ] Caching is configured
- [ ] Database queries are indexed

---

## Part 8: Monitoring and Maintenance

### 8.1 Render Monitoring

- Use Render's built-in metrics
- Check response times
- Monitor error rates
- Review logs regularly

### 8.2 Vercel Monitoring

- Use Vercel Analytics
- Check Web Vitals
- Monitor build failures
- Review deployment logs

### 8.3 MongoDB Atlas Monitoring

- Atlas provides free monitoring
- Check connection stats
- Monitor query performance
- Review storage usage

### 8.4 Backup Strategy

- MongoDB Atlas has automated backups
- Export data regularly for additional safety
- Keep .env files backed up securely
- Document any custom configurations

---

## Part 9: Troubleshooting

### 9.1 Common Issues

**Backend won't start:**
- Check PORT environment variable (Render sets this automatically)
- Verify MONGODB_URI is correct
- Check logs in Render dashboard

**CORS errors:**
- Verify CORS_ORIGIN includes your Vercel URL
- Check CLIENT_URL is set correctly
- Ensure cookies are being sent with credentials

**Database connection fails:**
- Verify MongoDB Atlas IP whitelist
- Check username/password in connection string
- Ensure cluster is running

**Frontend can't reach backend:**
- Verify NEXT_PUBLIC_API_BASE_URL is correct
- Check backend is deployed and running
- Test backend health endpoint directly

**Google OAuth fails:**
- Verify redirect URIs match exactly
- Check CLIENT_ID and CLIENT_SECRET
- Ensure callback URL is accessible

### 9.2 Getting Help

- Check Render logs: Dashboard → Service → Logs
- Check Vercel logs: Dashboard → Project → Logs
- Check MongoDB Atlas logs: Cluster → Metrics
- Review this deployment guide
- Check project documentation

---

## Part 10: Cost Estimation

### Free Tier (Development)

- **Render**: Free tier available (with spin-down)
- **Vercel**: Free tier available (Hobby plan)
- **MongoDB Atlas**: M0 free tier (512 MB storage)
- **Estimated monthly cost**: $0

### Production (Recommended)

- **Render**: ~$7-25/month (Starter plan)
- **Vercel**: ~$20/month (Pro plan)
- **MongoDB Atlas**: ~$9-57/month (M10-M20)
- **Estimated monthly cost**: $36-107

### Optional Services

- **Gemini API**: Pay-as-you-go (free tier available)
- **SMS**: Pay-per-message (~BDT 0.50-1.00 per SMS)
- **NASA Earthdata**: Free (but requires request limits)

---

## Appendix A: Quick Reference

### Environment Variables Summary

**Backend (Render):**
- `MONGODB_URI` - Required
- `JWT_SECRET` - Required
- `GEMINI_API_KEY` - Required
- `PORT` - Auto-set by Render
- `NODE_ENV` - Set to production
- `CORS_ORIGIN` - Frontend URL
- `CLIENT_URL` - Frontend URL
- `GOOGLE_CLIENT_ID` - Optional
- `GOOGLE_CLIENT_SECRET` - Optional
- `SMS_PROVIDER` - Optional
- `SMS_NET_BD_API_KEY` - Optional
- `SMS_NET_BD_SENDER_ID` - Optional
- `SMS_LIVE` - Optional (default 0)

**Frontend (Vercel):**
- `NEXT_PUBLIC_API_BASE_URL` - Required (Backend URL + /api/v1)

### Important URLs

- Backend Health: `https://your-api.onrender.com/api/v1/health`
- Frontend: `https://your-frontend.vercel.app`
- MongoDB Atlas: https://cloud.mongodb.com
- Render Dashboard: https://dashboard.render.com
- Vercel Dashboard: https://vercel.com/dashboard

### Commands

**Local Development:**
```bash
# Backend
cd server
npm install
npm run dev

# Frontend
cd client
npm install
npm run dev
```

**Deployment:**
```bash
# Render (via CLI)
npm i -g render-cli
render login
render deploy

# Vercel (via CLI)
npm i -g vercel
vercel login
vercel --prod
```

---

## Contact & Support

For issues or questions:
- Check project documentation
- Review GitHub issues
- Contact development team

---

**Last Updated:** December 25, 2026
**Version:** 1.0.0
