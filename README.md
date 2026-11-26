# UNIFY — University Social Networking Platform

UNIFY is a full-stack university social networking, real-time communication, academic resource sharing, and Gemini AI study platform built exclusively for students and teachers within their private university community.

## Tech Stack
- **Frontend:** React 19, Vite, React Router, Lucide Icons, Modern CSS (`color-scheme`, `light-dark()`, native `<dialog>`, native `[popover]`)
- **Backend:** Node.js, Express, Socket.IO (real-time messaging, presence, typing, read receipts, notifications, WebRTC voice/video call signaling)
- **Database:** MongoDB (Mongoose ODM with 16 structured collections, indexes, and university-level tenant isolation)
- **Media & Document Storage:** Cloudinary
- **AI Features:** Google Gemini API (server-side proxy only)

## Environment Variables (`.env`)
See `.env.example` for all required variables:
- `MONGO_URI`: MongoDB Atlas or MongoDB connection string
- `JWT_SECRET`: Secret key for signing `httpOnly` session cookies and tokens
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Cloudinary credentials for image/video/voice/document uploads
- `GEMINI_API_KEY`, `GEMINI_MODEL`: Google Gemini API key for AI Assistant features
- `PORT`: Backend server port (default `5001`)
- `CLIENT_URL`: Frontend origin (default `http://localhost:5173`)

## Running Locally
```bash
# Install dependencies
npm install && npm --prefix server install && npm --prefix client install

# Seed SRM University (MCA Department) demo data
npm run seed

# Run both API server (5001) and Vite frontend (5173)
npm run dev
```

## Demo Accounts (SRM Institute of Science and Technology — MCA Department)
Password for all demo accounts: `Unify@1234`
Campus Invite Code: `SRM-MCA26`
- **HOD / Admin (Teacher):** `rajeshwari.iyer@srmist.edu.in` (Dr. Rajeshwari Iyer)
- **Faculty (Teacher):** `arvind.s@srmist.edu.in` (Prof. Arvind Subramanian)
- **Faculty (Teacher):** `meenakshi.s@srmist.edu.in` (Prof. Meenakshi Sundaram)
- **Students:** `aarav.sharma@srmist.edu.in`, `priya.nair@srmist.edu.in`, `rohan.verma@srmist.edu.in`, `ananya.k@srmist.edu.in`, `karthik.reddy@srmist.edu.in`, `sneha.patel@srmist.edu.in`, `vikram.joshi@srmist.edu.in`
