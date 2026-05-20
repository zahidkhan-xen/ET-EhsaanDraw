import { useParams } from "react-router-dom";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  updateDoc,
  getDoc,
} from "firebase/firestore";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import EhsaanDrawScreen from "../Navbar";
import { database } from "../../../firebaseConfig";
import { useGithub } from "../../githubContext";

interface SceneData {
  id: string;
  scenes1: string;
}

interface ShareData {
  id: string;
  userId: string;
  scenesData: SceneData[];
  sceneId: string;
  editMode: boolean;
}

const SketchingPad: React.FC = () => {
  const [updatedScenes, setUpdatedScenes] = useState<SceneData[]>([]);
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
  }, [githubId, id]);

  const verifyEditPermissions = async (shareId: string) => {
    try {
      const sharedDocRef = doc(database, "share", shareId);
      const sharedDocSnap = await getDoc(sharedDocRef);
      
      if (sharedDocSnap.exists()) {
        const shareData = sharedDocSnap.data() as ShareData;
        
        // Check if current user is the owner
        if (shareData.userId === githubId) {
          setIsOwner(true);
          setCanEdit(true);
          // Load the original data for editing
          const appdataRef = collection(database, "users", `${githubId}/scenes`);
          const docSnap = await getDocs(appdataRef);
          const scenesData: SceneData[] = docSnap.docs.map((doc) => ({
            ...doc.data(),
            id: doc.id,
          })) as SceneData[];

          const filteredScenes = scenesData.find((scene) => scene.id === shareData.sceneId);
          if (filteredScenes) {
            setUpdatedScenes(JSON.parse(filteredScenes.scenes1));
          }
        } else {
          // For non-owners
          setIsOwner(false);
          setCanEdit(shareData.editMode || false);
          
          // Load the shared data
          const parsedScenesData = parseData(shareData.scenesData);
          setUpdatedScenes(parsedScenesData as SceneData[]);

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
      const scenesData: SceneData[] = docSnap.docs.map((doc) => ({
        ...doc.data(),
        id: doc.id,
      })) as SceneData[];

      const filteredScenes = scenesData.find((scene) => scene.id === id);
      if (filteredScenes) {
        setUpdatedScenes(JSON.parse(filteredScenes.scenes1));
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

  const shareScenesData = async (allowEdit: boolean = false) => {
    try {
      if (!githubId) {
        toast.error("User ID is not available.");
        return;
      }
      if (!updatedScenes || updatedScenes.length === 0) {
        toast.error("Scenes data is empty or not initialized.");
        return;
      }

      if (!id) {
        toast.error("Scene ID is not available.");
        return;
      }

      const appdataRef = collection(database, "share");
      const sanitizedScenes = sanitizeData(updatedScenes);
      const shareDoc = {
        userId: githubId,
        scenesData: sanitizedScenes,
        sceneId: id,
        editMode: allowEdit,
        createdAt: new Date(),
        lastUpdated: new Date()
      };

      const docRef = await addDoc(appdataRef, shareDoc);
      const shareableLink = `${window.location.origin}/shared/${docRef.id}`;

      await navigator.clipboard.writeText(shareableLink);
      toast.success(`Shareable link copied to clipboard! ${allowEdit ? '(Edit enabled)' : '(View only)'}`);
    } catch (error) {
      console.error("Error sharing data:", error);
      toast.error("Failed to share data.");
    }
  };

  const sanitizeData = (obj: any): any => {
    if (Array.isArray(obj)) {
      return obj.map((item) =>
        Array.isArray(item) ? JSON.stringify(item) : sanitizeData(item),
      );
    } else if (obj && typeof obj === "object") {
      return Object.fromEntries(
        Object.entries(obj)
          .filter(([_, value]) => value !== undefined)
          .map(([key, value]) => [key, sanitizeData(value)]),
      );
    }
    return obj;
  };

  const updateData = async (elements: any[]): Promise<boolean> => {
    if (!id) {
      toast.error("Please select a document or create a new one.");
      return false;
    }

    // If we're on a shared page, update the shared document
    if (isSharedPage && shareDocId) {
      setIsSaving(true);
      try {
        const updateValue = doc(database, "share", shareDocId);
        await updateDoc(updateValue, { 
          scenesData: sanitizeData(elements),
          lastUpdated: new Date()
        });
        
        // If owner, also update the original document
        if (isOwner) {
          const originalUpdateValue = doc(database, "users", `${githubId}/scenes`, id);
          await updateDoc(originalUpdateValue, { scenes1: JSON.stringify(elements) });
        }
        
        setUpdatedScenes(elements);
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
    
    // Original update logic for owner's own document
    setIsSaving(true);
    try {
      const updateValue = doc(database, "users", `${githubId}/scenes`, id);
      await updateDoc(updateValue, { scenes1: JSON.stringify(elements) });
      setUpdatedScenes(elements);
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