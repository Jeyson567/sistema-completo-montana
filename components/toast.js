const ensureToastRoot = () => {
  let root = document.getElementById("toast-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "toast-root";
    root.className = "fixed top-4 right-4 z-[60] space-y-2";
    document.body.appendChild(root);
  }
  return root;
};

export const showToast = (message, type = "info") => {
  const root = ensureToastRoot();
  const tones = { info: "gm-toast-info", success: "gm-toast-success", error: "gm-toast-error" };
  const node = document.createElement("div");
  node.className = `gm-toast ${tones[type] ?? tones.info}`;
  node.setAttribute("role", type === "error" ? "alert" : "status");
  node.textContent = message;
  root.appendChild(node);
  setTimeout(() => node.remove(), 4500);
};
