import { useParams } from "react-router-dom";
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  getDoc,
  setDoc,
} from "firebase/firestore";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import EhsaanDrawScreen from "../Navbar";
import { database } from "../../../firebaseConfig";
import { useGithub } from "../../githubContext";

interface SceneDoc {
  id: string;
  scenes1: string;
  files1?: string;
  shareId?: string;
}

type SceneElement = Record<string, unknown>;

interface ShareData {
  userId: string;
  scenesData: unknown;
  sceneId: string;
  editMode: boolean;
  files1?: string;
}

const SketchingPad: React.FC = () => {
  const [updatedScenes, setUpdatedScenes] = useState<SceneElement[]>([]);
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({});
  const [existingShareId, setExistingShareId] = useState<string | null>(null);
  const { id } = useParams<{ id: string }>();
  const { githubId } = useGithub();
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isSharedPage, setIsSharedPage] = useState<boolean>(false);
  const [canEdit, setCanEdit] = useState<boolean>(false);
  const [shareDocId, setShareDocId] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState<boolean>(true);

  useEffect(() => {
    const pathname = window.location.pathname;
    if (pathname.includes('/shared/')) {
      setIsSharedPage(true);
      const shareId = pathname.split('/shared/')[1];
      setShareDocId(shareId);
      verifyEditPermissions(shareId);
    } else {
      setIsOwner(true);
      setCanEdit(true);
      getData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [githubId, id]);

  const verifyEditPermissions = async (shareId: string) => {
    try {
      const sharedDocRef = doc(database, "share", shareId);
      const sharedDocSnap = await getDoc(sharedDocRef);

      if (sharedDocSnap.exists()) {
        const shareData = sharedDocSnap.data() as ShareData;

        if (shareData.userId === githubId) {
          setIsOwner(true);
          setCanEdit(true);
          const appdataRef = collection(database, "users", `${githubId}/scenes`);
          const docSnap = await getDocs(appdataRef);
          const scenesData = docSnap.docs.map((d) => ({
            ...(d.data() as Omit<SceneDoc, "id">),
            id: d.id,
          }));

          const filteredScenes = scenesData.find((scene) => scene.id === shareData.sceneId);
          if (filteredScenes) {
            const parsed = typeof filteredScenes.scenes1 === "string" && filteredScenes.scenes1
              ? JSON.parse(filteredScenes.scenes1)
              : (Array.isArray(filteredScenes.scenes1) ? filteredScenes.scenes1 : []);
            setUpdatedScenes(parsed as SceneElement[]);
            if (filteredScenes.files1) {
              setFileUrls(JSON.parse(filteredScenes.files1) as Record<string, string>);
            }
          }
        } else {
          setIsOwner(false);
          setCanEdit(shareData.editMode || false);
          setUpdatedScenes(parseData(shareData.scenesData) as SceneElement[]);
          if (shareData.files1) {
            setFileUrls(JSON.parse(shareData.files1) as Record<string, string>);
          }
        }
      } else {
        toast.error("Shared document not found.");
      }
    } catch (error) {
      console.error("Error verifying permissions:", error);
      toast.error("Failed to verify permissions.");
    }
  };

  const getData = async () => {
    try {
      const appdataRef = collection(database, "users", `${githubId}/scenes`);
      const docSnap = await getDocs(appdataRef);
      const scenesData = docSnap.docs.map((d) => ({
        ...(d.data() as Omit<SceneDoc, "id">),
        id: d.id,
      }));

      const filteredScenes = scenesData.find((scene) => scene.id === id);
      if (filteredScenes) {
        const parsed = typeof filteredScenes.scenes1 === "string" && filteredScenes.scenes1
          ? JSON.parse(filteredScenes.scenes1)
          : (Array.isArray(filteredScenes.scenes1) ? filteredScenes.scenes1 : []);
        setUpdatedScenes(parsed as SceneElement[]);
        if (filteredScenes.files1) {
          setFileUrls(JSON.parse(filteredScenes.files1) as Record<string, string>);
        }
        if (filteredScenes.shareId) {
          setExistingShareId(filteredScenes.shareId);
        }
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    }
  };

  const parseData = (obj: unknown): unknown => {
    if (Array.isArray(obj)) {
      return obj.map((item) =>
        typeof item === "string" && item.startsWith("[")
          ? JSON.parse(item)
          : parseData(item),
      );
    } else if (obj && typeof obj === "object") {
      return Object.fromEntries(
        Object.entries(obj).map(([key, value]) => [
          key,
          typeof value === "string" && value.startsWith("[")
            ? JSON.parse(value)
            : parseData(value),
        ]),
      );
    }
    return obj;
  };

  const sanitizeData = (obj: unknown): unknown => {
    if (Array.isArray(obj)) {
      return obj.map((item) =>
        Array.isArray(item) ? JSON.stringify(item) : sanitizeData(item),
      );
    } else if (obj && typeof obj === "object") {
      return Object.fromEntries(
        Object.entries(obj)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => [key, sanitizeData(value)]),
      );
    }
    return obj;
  };

  // Always produces the same shareable URL for this sketch.
  // Re-sharing updates the existing share doc (editMode + latest content).
  const shareScenesData = async (allowEdit: boolean = false) => {
    try {
      if (!githubId) { toast.error("User ID is not available."); return; }
      if (!id) { toast.error("Scene ID is not available."); return; }

      const sharePayload = {
        userId: githubId,
        scenesData: sanitizeData(updatedScenes),
        sceneId: id,
        editMode: allowEdit,
        files1: JSON.stringify(fileUrls),
        lastUpdated: new Date(),
      };

      let resolvedShareId = existingShareId;

      if (resolvedShareId) {
        // Update existing share doc — same URL, new editMode + latest content
        const shareRef = doc(database, "share", resolvedShareId);
        await updateDoc(shareRef, sharePayload);
      } else {
        // First time sharing — create the share doc with a fixed ID derived from sceneId
        resolvedShareId = `${githubId}_${id}`;
        const shareRef = doc(database, "share", resolvedShareId);
        await setDoc(shareRef, { ...sharePayload, createdAt: new Date() });

        // Save shareId back to the scene doc so we find it next time
        const sceneRef = doc(database, "users", `${githubId}/scenes`, id);
        await updateDoc(sceneRef, { shareId: resolvedShareId });
        setExistingShareId(resolvedShareId);
      }

      const shareableLink = `${window.location.origin}/shared/${resolvedShareId}`;
      await navigator.clipboard.writeText(shareableLink);
      toast.success(`Link copied! ${allowEdit ? "Editable" : "View-only"} — same URL as before.`);
    } catch (error) {
      console.error("Error sharing data:", error);
      toast.error("Failed to share data.");
    }
  };

  const updateData = async (
    elements: SceneElement[],
    updatedFileUrls: Record<string, string>,
  ): Promise<boolean> => {
    if (!id) {
      toast.error("Please select a document or create a new one.");
      return false;
    }

    const mergedFileUrls = { ...fileUrls, ...updatedFileUrls };

    if (isSharedPage && shareDocId) {
      setIsSaving(true);
      try {
        const shareRef = doc(database, "share", shareDocId);
        await updateDoc(shareRef, {
          scenesData: sanitizeData(elements),
          files1: JSON.stringify(mergedFileUrls),
          lastUpdated: new Date(),
        });

        if (isOwner) {
          const originalRef = doc(database, "users", `${githubId}/scenes`, id);
          await updateDoc(originalRef, {
            scenes1: JSON.stringify(elements),
            files1: JSON.stringify(mergedFileUrls),
          });
        }

        setUpdatedScenes(elements);
        setFileUrls(mergedFileUrls);
        toast.success("Changes saved successfully!");
        return true;
      } catch (error) {
        console.error("Error saving document:", error);
        toast.error("Failed to save changes.");
        return false;
      } finally {
        setIsSaving(false);
      }
    }

    setIsSaving(true);
    try {
      const updateRef = doc(database, "users", `${githubId}/scenes`, id);
      await updateDoc(updateRef, {
        scenes1: JSON.stringify(elements),
        files1: JSON.stringify(mergedFileUrls),
      });
      setUpdatedScenes(elements);
      setFileUrls(mergedFileUrls);
      toast.success("Sketch saved successfully!");
      return true;
    } catch (error) {
      console.error("Error saving sketch:", error);
      toast.error("Failed to save sketch.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <EhsaanDrawScreen
        updateData={updateData}
        scenes={updatedScenes}
        fileUrls={fileUrls}
        shareScenesData={shareScenesData}
        isSaving={isSaving}
        readOnly={isSharedPage && !canEdit}
        canEdit={canEdit}
        isOwner={isOwner}
      />
    </div>
  );
};

export default SketchingPad;
