(() => {
  const form = document.getElementById("upload-form");
  const input = document.getElementById("files");
  const dropzone = document.getElementById("dropzone");
  const fileList = document.getElementById("file-list");
  const fileCount = document.getElementById("file-count");

  if (!form || !input || !dropzone || !fileList) {
    return;
  }

  const maxFiles = Number(form.dataset.maxFiles || 20);
  const maxBytes = Number(form.dataset.maxBytes || 1000000);

  function formatSize(bytes) {
    if (bytes < 1000) return `${bytes} B`;
    if (bytes < 1000000) return `${(bytes / 1000).toFixed(1)} KB`;
    return `${(bytes / 1000000).toFixed(2)} MB`;
  }

  function renderFileList() {
    const files = Array.from(input.files || []);
    fileList.innerHTML = "";

    if (fileCount) {
      fileCount.textContent = files.length ? `${files.length} file${files.length === 1 ? "" : "s"} selected` : "";
    }

    if (!files.length) {
      fileList.hidden = true;
      return;
    }

    fileList.hidden = false;
    files.forEach((file) => {
      const item = document.createElement("li");
      const problems = [];
      if (!file.name.toLowerCase().endsWith(".txt")) {
        problems.push("not a .txt file");
      }
      if (file.size > maxBytes) {
        problems.push("over 1 MB");
      }
      if (problems.length) {
        item.classList.add("is-invalid");
      }

      const name = document.createElement("span");
      name.className = "file-name";
      name.textContent = file.name;

      const meta = document.createElement("span");
      meta.className = "file-meta";
      meta.textContent = problems.length
        ? `${formatSize(file.size)} - ${problems.join(", ")}`
        : formatSize(file.size);

      item.append(name, meta);
      fileList.appendChild(item);
    });

    if (files.length > maxFiles) {
      const warning = document.createElement("li");
      warning.className = "file-warning";
      warning.textContent = `Too many files: choose at most ${maxFiles}.`;
      fileList.appendChild(warning);
    }
  }

  input.addEventListener("change", renderFileList);

  ["dragenter", "dragover"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.add("is-dragging");
    });
  });

  ["dragleave", "dragend", "drop"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.remove("is-dragging");
    });
  });

  dropzone.addEventListener("drop", (event) => {
    const dropped = event.dataTransfer && event.dataTransfer.files;
    if (!dropped || !dropped.length) return;

    try {
      const transfer = new DataTransfer();
      Array.from(dropped).forEach((file) => transfer.items.add(file));
      input.files = transfer.files;
      renderFileList();
    } catch (_error) {
      // Some browsers do not allow assigning input.files; the file picker still works.
    }
  });

  form.addEventListener("submit", (event) => {
    const selected = input.files ? input.files.length : 0;
    if (selected < 2) {
      event.preventDefault();
      if (fileCount) {
        fileCount.textContent =
          selected === 0
            ? "Choose at least two .txt files first."
            : "Add one more .txt file to compare.";
      }
      dropzone.classList.remove("shake");
      // Restart the subtle attention animation.
      void dropzone.offsetWidth;
      dropzone.classList.add("shake");
    }
  });

  renderFileList();
})();
