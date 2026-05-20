import React, { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { Excalidraw, THEME } from "@excalidraw/excalidraw";
import { ArrowLeft, Moon, Share2, Sun, Edit, Eye, Save } from "lucide-react";
import { ThemeContext } from "../../themeContext";
import "./index.css";

interface EhsaanDrawScreenProps {
  updateData?: (elements: any) => Promise<boolean>;
  scenes: any[];
  shareScenesData?: (allowEdit: boolean) => void;
  readOnly?: boolean;
  isSaving?: boolean;
  canEdit?: boolean;
  isOwner?: boolean;
}

const EhsaanDrawScreen: React.FC<EhsaanDrawScreenProps> = ({
  updateData,
  scenes,
  shareScenesData,
  readOnly = false,
  isSaving,
  canEdit = false,
  isOwner = true,
}) => {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const [excalidrawAPI, setExcalidrawAPI] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (excalidrawAPI) {
      excalidrawAPI.updateScene({ elements: scenes });
      excalidrawAPI.updateScene({ appState: { theme } });
    }
  }, [scenes, excalidrawAPI, theme]);

  const handleSave = async () => {
    if (excalidrawAPI && updateData) {
      const sceneElements = excalidrawAPI.getSceneElements();
      const saveSuccessful = await updateData(sceneElements);
      if (saveSuccessful) {
        toast.success("Saved successfully");
      }
    }
  };

  const handleBack = () => {
    navigate("/");
  };

  const handleShareViewOnly = () => {
    if (shareScenesData) {
      shareScenesData(false);
    }
  };

  const handleShareEditable = () => {
    if (shareScenesData) {
      shareScenesData(true);
    }
  };

  return (
    <div style={{ height: "100vh", position: "relative" }}>
      <Excalidraw
        excalidrawAPI={(api) => setExcalidrawAPI(api)}
        initialData={{
          appState: { theme: theme === THEME.LIGHT ? THEME.LIGHT : THEME.DARK },
          elements: scenes,
        }}
        viewModeEnabled={readOnly}
        renderTopRightUI={() => (
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: "10px",
              padding: "5px"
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
                disabled={isSaving}
                onClick={handleSave}
                title="Save changes"
              >
                {isSaving ? <Save size={16} className="spinner" /> : <Save size={20} />}
                <span style={{ marginLeft: "5px" }}>
                  {isSaving ? "Saving..." : "Save"}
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
      
      {/* Status indicator */}
      {!isOwner && (
        <div style={{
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
          boxShadow: "0 2px 10px rgba(0,0,0,0.1)"
        }}>
          {canEdit ? "✏️ Edit Mode" : "👀 View Only"}
          {!isOwner && <div style={{ fontSize: "12px", opacity: "0.8" }}>Shared document</div>}
        </div>
      )}
    </div>
  );
};

export default EhsaanDrawScreen;