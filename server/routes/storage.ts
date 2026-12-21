import express, { Router, type IRouter, type Request, type Response } from "express";
import { asyncHandler } from "../lib/async-handler.ts";
import {
  MAX_PRIVATE_FILE_SIZE,
  verifyStagingUploadToken,
  writeStagingObjectByKey,
} from "../lib/private-invoice-storage.ts";

const router: IRouter = Router();

router.put(
  "/storage/upload/:token",
  express.raw({ type: "*/*", limit: MAX_PRIVATE_FILE_SIZE }),
  asyncHandler(async (req: Request, res: Response): Promise<void> => {
    const tokenParam = Array.isArray(req.params.token)
      ? req.params.token[0]
      : req.params.token;
    const key = verifyStagingUploadToken(tokenParam);
    if (!key) {
      res.status(403).json({ error: "Upload URL is invalid or expired." });
      return;
    }

    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (body.length < 1 || body.length > MAX_PRIVATE_FILE_SIZE) {
      res.status(400).json({ error: "Uploaded file must be between 1 byte and 5 MB." });
      return;
    }

    await writeStagingObjectByKey(key, body, req.get("content-type"));
    res.status(200).json({ ok: true });
  }),
);

export default router;
