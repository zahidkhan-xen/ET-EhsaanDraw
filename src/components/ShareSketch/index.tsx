import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import toast from "react-hot-toast";
import EhsaanDrawScreen from "../Navbar";
import { database } from "../../../firebaseConfig";
import { useGithub } from "../../githubContext";

type SceneElement = Record<string, unknown>;

const SharedPage: React.FC = () => {
  const [sharedScenes, setSharedScenes] = useState<SceneElement[]>([]);
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({});
  const [canEdit, setCanEdit] = useState<boolean>(false);
  const [isOwner, setIsOwner] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [originalSceneId, setOriginalSceneId] = useState<string | null>(null);
  const [ownerUserId, setOwnerUserId] = useState<string | null>(null);
  const { shareId } = useParams<{ shareId: string }>();
  const { githubId } = useGithub();

  useEffect(() => {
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

    const fetchSharedData = async () => {
      if (!shareId) {
        toast.error("No share ID provided.");
        return;
      }

      try {
        const sharedDocRef = doc(database, "share", shareId);
        const sharedDocSnap = await getDoc(sharedDocRef);
        if (sharedDocSnap.exists()) {
          const shareData = sharedDocSnap.data();

          setOriginalSceneId(shareData.sceneId as string);
          setOwnerUserId(shareData.userId as string);

          if (shareData.userId === githubId) {
            setIsOwner(true);
            setCanEdit(true);
          } else {
            setIsOwner(false);
            setCanEdit((shareData.editMode as boolean) || false);
          }

          setSharedScenes(parseData(shareData.scenesData) as SceneElement[]);

          if (shareData.files1) {
            setFileUrls(JSON.parse(shareData.files1 as string) as Record<string, string>);
          }
        } else {
          toast.error("Shared document not found.");
        }
      } catch (error) {
        console.error("Error fetching shared data:", error);
        toast.error("Failed to fetch shared data.");
      }
    };

    fetchSharedData();
  }, [shareId, githubId]);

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

  const updateData = async (
    elements: SceneElement[],
    updatedFileUrls: Record<string, string>,
  ): Promise<boolean> => {
    if (!shareId) {
      toast.error("No share ID available.");
      return false;
    }

    const mergedFileUrls = { ...fileUrls, ...updatedFileUrls };

    setIsSaving(true);
    try {
      const sharedDocRef = doc(database, "share", shareId);
      await updateDoc(sharedDocRef, {
        scenesData: sanitizeData(elements),
        files1: JSON.stringify(mergedFileUrls),
        lastUpdated: new Date(),
        updatedBy: githubId,
      });

      if (canEdit && originalSceneId && ownerUserId) {
        try {
          const originalDocRef = doc(
            database,
            "users",
            `${ownerUserId}/scenes`,
            originalSceneId,
          );
          await updateDoc(originalDocRef, {
            scenes1: JSON.stringify(elements),
            files1: JSON.stringify(mergedFileUrls),
            lastUpdated: new Date(),
          });
          toast.success("Changes saved to original document!");
        } catch (error) {
          console.error("Error updating original document:", error);
          toast.success("Changes saved to shared document!");
        }
      } else {
        toast.success("Changes saved to shared document!");
      }

      setSharedScenes(elements);
      setFileUrls(mergedFileUrls);
      return true;
    } catch (error) {
      console.error("Error saving document:", error);
      toast.error("Failed to save changes.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <EhsaanDrawScreen
        scenes={sharedScenes}
        fileUrls={fileUrls}
        readOnly={!canEdit}
        canEdit={canEdit}
        isOwner={isOwner}
        updateData={canEdit ? updateData : undefined}
        isSaving={isSaving}
      />
    </div>
  );
};

export default SharedPage;
