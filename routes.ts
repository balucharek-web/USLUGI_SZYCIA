import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertWzorSchema } from "@shared/schema";

export async function registerRoutes(app: Express): Promise<Server> {
  app.get("/api/wzory", async (req, res) => {
    try {
      const wzory = await storage.getAllWzory();
      res.json(wzory);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/api/wzory/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const wzor = await storage.getWzor(id);
      if (!wzor) {
        return res.status(404).json({ message: "Wzór nie znaleziony" });
      }
      res.json(wzor);
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/api/wzory", async (req, res) => {
    try {
      const validatedData = insertWzorSchema.parse(req.body);
      const wzor = await storage.createWzor(validatedData);
      res.status(201).json(wzor);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.patch("/api/wzory/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { wzor } = req.body;
      
      if (!wzor || typeof wzor !== 'string') {
        return res.status(400).json({ message: "Wzór jest wymagany" });
      }
      
      const updated = await storage.updateWzor(id, wzor);
      res.json(updated);
    } catch (error: any) {
      res.status(400).json({ message: error.message });
    }
  });

  app.delete("/api/wzory/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteWzor(id);
      res.status(204).send();
    } catch (error: any) {
      res.status(500).json({ message: error.message });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}