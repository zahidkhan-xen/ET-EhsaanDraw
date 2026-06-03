import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Excalidraw, THEME } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/types/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types/types";
import { ArrowLeft, Moon, Share2, Sun, Edit, Eye, Save } from "lucide-react";
import { ThemeContext } from "../../themeContext";
import { uploadImageToCloudinary } from "../../utils/uploadImage";
import "./index.css";

type SceneElement = Record<string, unknown>;

interface EhsaanDrawScreenProps {
  updateData?: (elements: SceneElement[], fileUrls: Record<string, string>) => Promise<boolean>;
  scenes: SceneElement[];
  fileUrls?: Record<string, string>;
  shareScenesData?: (allowEdit: boolean) => void;
  readOnly?: boolean;
  isSaving?: boolean;
  canEdit?: boolean;
  isOwner?: boolean;
}

const EhsaanDrawScreen: React.FC<EhsaanDrawScreenProps> = ({
  updateData,
  scenes,
  fileUrls = {},
  shareScenesData,
  readOnly = false,
  isSaving,
  canEdit = false,
  isOwner = true,
}) => {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawImperativeAPI | null>(null);
  const [isSavingLocal, setIsSavingLocal] = useState(false);
  const navigate = useNavigate();

  // Accumulated fileId → Cloudinary URL map (grows as images are uploaded on save)
  const fileUrlsRef = useRef<Record<string, string>>({});

  // Keep ref in sync with prop (URLs loaded from Firestore on open)
  useEffect(() => {
    fileUrlsRef.current = { ...fileUrlsRef.current, ...fileUrls };
  }, [fileUrls]);

  // Restore images from Cloudinary when scenes load
  useEffect(() => {
    if (!excalidrawAPI) return;

    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string;

    // Build the full URL map: stored URLs + fallback for image elements
    // whose fileId is missing (handles old sketches saved before the fix)
    const allFileUrls: Record<string, string> = { ...fileUrls };
    scenes.forEach((el) => {
      const element = el as Record<string, unknown>;
      if (element.type === "image" && typeof element.fileId === "string") {
        const fid = element.fileId;
        if (!allFileUrls[fid] && cloudName) {
          const safeId = fid.replace(/[^a-zA-Z0-9_-]/g, "_");
          allFileUrls[fid] = `https://res.cloudinary.com/${cloudName}/image/upload/${safeId}`;
        }
      }
    });

    if (Object.keys(allFileUrls).length === 0) return;

    fileUrlsRef.current = { ...fileUrlsRef.current, ...allFileUrls };

    Promise.allSettled(
      Object.entries(allFileUrls).map(async ([fileId, url]) => {
        const res = await fetch(url);
        if (!res.ok) return null;
        const blob = await res.blob();
        const dataURL = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        return {
          id: fileId as never,
          dataURL: dataURL as never,
          mimeType: (blob.type || "image/png") as never,
          created: Date.now(),
        };
      }),
    ).then((results) => {
      const files = results
        .filter((r) => r.status === "fulfilled" && r.value !== null)
        .map((r) => (r as PromiseFulfilledResult<BinaryFiles[string]>).value);
      if (files.length > 0) excalidrawAPI.addFiles(files);
    });
  }, [excalidrawAPI, fileUrls, scenes]);

  // Sync elements and theme when scenes prop updates
  useEffect(() => {
    if (excalidrawAPI) {
      excalidrawAPI.updateScene({ elements: scenes as unknown as ExcalidrawElement[] });
      excalidrawAPI.updateScene({ appState: { theme: theme as "light" | "dark" } });
    }
  }, [scenes, excalidrawAPI, theme]);

  // At save time: upload any new images from the canvas directly, then persist
  const handleSave = useCallback(async () => {
    if (!excalidrawAPI || !updateData) return;
    setIsSavingLocal(true);

    try {
      const sceneElements = [...excalidrawAPI.getSceneElements()] as ExcalidrawElement[];
      const canvasFiles = excalidrawAPI.getFiles();

      // Diagnostics — check browser console on production to see these
      console.log("[EhsaanDraw] Save clicked");
      console.log("[EhsaanDraw] canvasFiles count:", Object.keys(canvasFiles).length, Object.keys(canvasFiles));
      console.log("[EhsaanDraw] fileUrlsRef keys:", Object.keys(fileUrlsRef.current));
      Object.entries(canvasFiles).forEach(([id, f]) => {
        const url = (f.dataURL as string) ?? "";
        console.log(`[EhsaanDraw] file ${id}: dataURL starts=${url.slice(0, 30)} inRef=${!!fileUrlsRef.current[id]}`);
      });

      // Upload any files not yet in Cloudinary
      const uploadJobs = Object.entries(canvasFiles)
        .filter(([fileId]) => !fileUrlsRef.current[fileId])
        .map(async ([fileId, fileData]) => {
          const dataURL = fileData.dataURL as string;
          if (!dataURL.startsWith("data:")) {
            console.warn("[EhsaanDraw] skipping fileId", fileId, "dataURL does not start with data:", dataURL?.slice(0, 50));
            return;
          }
          try {
            console.log("[EhsaanDraw] uploading", fileId, "to Cloudinary...");
            const url = await uploadImageToCloudinary(dataURL, fileId);
            console.log("[EhsaanDraw] uploaded", fileId, "→", url);
            fileUrlsRef.current[fileId] = url;
          } catch (err) {
            console.error("Upload failed for", fileId, err);
            toast.error("One or more images failed to upload.");
          }
        });

      if (uploadJobs.length > 0) {
        toast("Uploading images...", { icon: "⏳", duration: 2000 });
        await Promise.allSettled(uploadJobs);
      } else {
        console.log("[EhsaanDraw] no new files to upload, fileUrlsRef =", JSON.stringify(fileUrlsRef.current));
      }

      await updateData(
        sceneElements as unknown as SceneElement[],
        fileUrlsRef.current,
      );
    } finally {
      setIsSavingLocal(false);
    }
  }, [excalidrawAPI, updateData]);

  const handleBack = () => navigate("/");
  const handleShareViewOnly = () => shareScenesData?.(false);
  const handleShareEditable = () => shareScenesData?.(true);

  const saving = isSaving || isSavingLocal;

  return (
    <div style={{ height: "100vh", position: "relative" }}>
      <Excalidraw
        excalidrawAPI={(api) => setExcalidrawAPI(api)}
        initialData={{
          appState: { theme: theme === THEME.LIGHT ? THEME.LIGHT : THEME.DARK },
          elements: scenes as unknown as ExcalidrawElement[],
        }}
        viewModeEnabled={readOnly}
        renderTopRightUI={() => (
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: "10px",
              padding: "5px",
            }}
          >
            <button
              className={`button ${theme === THEME.LIGHT ? "button-light" : "button-dark"}`}
              onClick={handleBack}
              title="Back to home"
            >
              <ArrowLeft size={20} />
            </button>

            {isOwner && shareScenesData && (
              <div style={{ display: "flex", gap: "5px" }}>
                <button
                  className={`button ${theme === THEME.LIGHT ? "button-light" : "button-dark"}`}
                  onClick={handleShareViewOnly}
                  title="Create View-Only Link"
                >
                  <Eye size={20} />
                </button>
                <button
                  className={`button ${theme === THEME.LIGHT ? "button-light" : "button-dark"}`}
                  onClick={handleShareEditable}
                  title="Create Editable Link"
                >
                  <Edit size={20} />
                </button>
              </div>
            )}

            {!isOwner && shareScenesData && (
              <button
                className={`button ${theme === THEME.LIGHT ? "button-light" : "button-dark"}`}
                onClick={handleShareViewOnly}
                title="Share this document"
              >
                <Share2 size={20} />
              </button>
            )}

            {updateData && canEdit && (
              <button
                className={`button save-button ${theme === THEME.LIGHT ? "save-button-light" : "save-button-dark"}`}
                disabled={saving}
                onClick={handleSave}
                title="Save changes"
              >
                {saving ? <Save size={16} className="spinner" /> : <Save size={20} />}
                <span style={{ marginLeft: "5px" }}>
                  {saving ? "Saving..." : "Save"}
                </span>
              </button>
            )}

            <button
              className={`button ${theme === THEME.LIGHT ? "button-light" : "button-dark"}`}
              onClick={toggleTheme}
              title="Toggle theme"
            >
              {theme === THEME.LIGHT ? <Moon size={20} /> : <Sun size={20} />}
            </button>
          </div>
        )}
      />

      {!isOwner && (
        <div
          style={{
            position: "absolute",
            bottom: "15px",
            right: "15px",
            padding: "8px 12px",
            borderRadius: "6px",
            backgroundColor: theme === THEME.LIGHT ? "rgba(255,255,255,0.9)" : "rgba(0,0,0,0.9)",
            color: theme === THEME.LIGHT ? "black" : "white",
            fontSize: "14px",
            fontWeight: "500",
            border: `1px solid ${theme === THEME.LIGHT ? "#ddd" : "#444"}`,
            boxShadow: "0 2px 10px rgba(0,0,0,0.1)",
          }}
        >
          {canEdit ? "✏️ Edit Mode" : "👀 View Only"}
          {!isOwner && <div style={{ fontSize: "12px", opacity: "0.8" }}>Shared document</div>}
        </div>
      )}
    </div>
  );
};

export default EhsaanDrawScreen;
