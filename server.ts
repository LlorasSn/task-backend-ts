// server.ts
import express, { Request, Response } from "express";
import mongoose, { Document, Schema } from "mongoose";
import cors from "cors";
import http from "http";
import { Server } from "socket.io";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "http://localhost:5173", methods: ["GET", "POST"] },
});

app.use(cors());
app.use(express.json());

// --- Mongoose Models & Types ---
type Role = "TEAM_LEAD" | "MEMBER";

interface IUser extends Document {
  name: string;
  role: Role;
}

interface ITask extends Document {
  title: string;
  completed: boolean;
  assignedTo: mongoose.Types.ObjectId | IUser;
  createdBy: mongoose.Types.ObjectId | IUser;
}

const userSchema = new Schema<IUser>({
  name: { type: String, required: true },
  role: { type: String, enum: ["TEAM_LEAD", "MEMBER"], required: true },
});

const taskSchema = new Schema<ITask>(
  {
    title: { type: String, required: true },
    completed: { type: Boolean, default: false },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

const User = mongoose.model<IUser>("User", userSchema);
const Task = mongoose.model<ITask>("Task", taskSchema);

// --- Database Connection & Seeding ---
mongoose
  .connect("mongodb://127.0.0.1:27017/realtime-tasks-ts")
  .then(async () => {
    console.log("MongoDB Connected");
    // Seed database if empty
    const count = await User.countDocuments();
    if (count === 0) {
      await User.insertMany([
        { name: "Alice (Lead)", role: "TEAM_LEAD" },
        { name: "Bob (Member)", role: "MEMBER" },
        { name: "Charlie (Member)", role: "MEMBER" },
      ]);
      console.log("Database seeded with dummy users");
    }
  })
  .catch((err) => console.error(err));

// --- REST API Routes ---
app.get("/users", async (req: Request, res: Response) => {
  const users = await User.find();
  res.json(users);
});

app.get("/tasks", async (req: Request, res: Response) => {
  const tasks = await Task.find()
    .populate("assignedTo")
    .populate("createdBy")
    .sort({ createdAt: -1 });
  res.json(tasks);
});

app.post("/tasks", async (req: Request, res: Response) => {
  const { title, assignedTo, createdBy } = req.body;
  const task = new Task({ title, assignedTo, createdBy });
  await task.save();

  const populatedTask = await Task.findById(task._id)
    .populate("assignedTo")
    .populate("createdBy");

  io.emit("taskCreated", populatedTask);
  res.json(populatedTask);
});

app.put("/tasks/:id", async (req: Request, res: Response) => {
  const task = await Task.findByIdAndUpdate(
    req.params.id,
    { completed: req.body.completed },
    { new: true },
  )
    .populate("assignedTo")
    .populate("createdBy");

  io.emit("taskUpdated", task);
  res.json(task);
});

app.delete("/tasks/:id", async (req: Request, res: Response) => {
  await Task.findByIdAndDelete(req.params.id);
  io.emit("taskDeleted", req.params.id);
  res.json({ message: "Deleted" });
});

// --- Socket.io ---
io.on("connection", (socket) => {
  console.log("User connected:", socket.id);
  socket.on("disconnect", () => console.log("User disconnected"));
});

server.listen(5000, () => console.log("Server running on port 5000"));
