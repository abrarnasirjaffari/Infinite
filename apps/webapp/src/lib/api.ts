import type { AgentProfile, AgentTask } from "@infinite/shared";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export async function fetchTasks(): Promise<AgentTask[]> {
  const res = await fetch(`${API_URL}/api/tasks`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load tasks");
  const data = await res.json();
  return data.tasks;
}

export async function fetchProfile(): Promise<AgentProfile> {
  const res = await fetch(`${API_URL}/api/profile`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load profile");
  return res.json();
}

export async function createTask(
  instruction: string,
  budgetCapUsd: number
): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ instruction, budgetCapUsd }),
  });
  if (!res.ok) throw new Error("Failed to start task");
  const data = await res.json();
  return data.task;
}

export async function decideApproval(
  taskId: string,
  decision: "approve" | "reject",
  via: "web" | "voice" = "web"
): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/approval`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, via }),
  });
  if (!res.ok) throw new Error("Failed to submit approval");
  const data = await res.json();
  return data.task;
}

export async function restoreCheckpoint(
  taskId: string,
  checkpointId: string
): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ checkpointId }),
  });
  if (!res.ok) throw new Error("Failed to restore snapshot");
  const data = await res.json();
  return data.task;
}

export async function hardStopTask(taskId: string): Promise<AgentTask> {
  const res = await fetch(`${API_URL}/api/tasks/${taskId}/stop`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to stop task");
  const data = await res.json();
  return data.task;
}
