(() => {
  const form = document.getElementById("upload-form");
  const input = document.getElementById("files");
  const dropzone = document.getElementById("dropzone");
  const fileList = document.getElementById("file-list");
  const fileToolbar = document.getElementById("file-toolbar");
  const fileCount = document.getElementById("file-count");
  const formMessage = document.getElementById("form-message");
  const addButton = document.getElementById("add-files-button");

  if (form && input && dropzone && fileList) {
    const maxFiles = Number(form.dataset.maxFiles || 20);
    const maxBytes = Number(form.dataset.maxBytes || 1000000);
    let selectedFiles = [];
    let messageTimer = null;

    function canSyncInput() {
      try {
        return typeof DataTransfer === "function" && Boolean(new DataTransfer().items);
      } catch (_error) {
        return false;
      }
    }

    const syncSupported = canSyncInput();

    function fileKey(file) {
      return `${file.name}::${file.size}::${file.lastModified}`;
    }

    function syncInput() {
      if (!syncSupported) return;
      const transfer = new DataTransfer();
      selectedFiles.forEach((file) => transfer.items.add(file));
      input.files = transfer.files;
    }

    function hideMessage() {
      if (!formMessage) return;
      window.clearTimeout(messageTimer);
      formMessage.hidden = true;
      formMessage.textContent = "";
    }

    function showMessage(text) {
      if (!formMessage) return;
      window.clearTimeout(messageTimer);
      formMessage.textContent = text;
      formMessage.hidden = false;
      messageTimer = window.setTimeout(() => {
        formMessage.hidden = true;
      }, 6500);
    }

    function formatSize(bytes) {
      if (bytes < 1000) return `${bytes} B`;
      if (bytes < 1000000) return `${(bytes / 1000).toFixed(1)} KB`;
      return `${(bytes / 1000000).toFixed(2)} MB`;
    }

    function nameCounts() {
      const counts = new Map();
      selectedFiles.forEach((file) => counts.set(file.name, (counts.get(file.name) || 0) + 1));
      return counts;
    }

    function fileProblems(file, counts) {
      const problems = [];
      if (!file.name.toLowerCase().endsWith(".txt")) problems.push("not a .txt file");
      if (file.size > maxBytes) problems.push("over 1 MB");
      if (file.size === 0) problems.push("file is empty");
      if (counts.get(file.name) > 1) problems.push("duplicate file name");
      return problems;
    }

    function shakeDropzone() {
      dropzone.classList.remove("shake");
      // Restart the subtle attention animation.
      void dropzone.offsetWidth;
      dropzone.classList.add("shake");
    }

    function render({ notice = "" } = {}) {
      fileList.innerHTML = "";
      if (fileToolbar) fileToolbar.hidden = selectedFiles.length === 0;

      if (fileCount) {
        fileCount.textContent = selectedFiles.length
          ? `${selectedFiles.length} of ${maxFiles} files selected`
          : "";
      }

      if (!selectedFiles.length) {
        fileList.hidden = true;
        if (notice) showMessage(notice);
        else hideMessage();
        return;
      }

      fileList.hidden = false;
      const counts = nameCounts();

      selectedFiles.forEach((file, index) => {
        const problems = fileProblems(file, counts);
        const item = document.createElement("li");
        if (problems.length) item.classList.add("is-invalid");
        item.style.animationDelay = `${Math.min(index, 8) * 28}ms`;

        const main = document.createElement("div");
        main.className = "file-main";

        const name = document.createElement("span");
        name.className = "file-name";
        name.textContent = file.name;

        const meta = document.createElement("span");
        meta.className = "file-meta";
        meta.textContent = problems.length
          ? `${formatSize(file.size)} - ${problems.join(", ")}`
          : formatSize(file.size);

        main.append(name, meta);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "file-remove";
        remove.setAttribute("aria-label", `Remove ${file.name}`);
        remove.title = "Remove file";
        remove.textContent = "\u00d7";
        remove.addEventListener("click", () => removeFile(index));

        item.append(main, remove);
        fileList.appendChild(item);
      });

      if (selectedFiles.length > maxFiles) {
        const warning = document.createElement("li");
        warning.className = "file-warning";
        warning.textContent = `Too many files: keep at most ${maxFiles} (${selectedFiles.length} selected).`;
        fileList.appendChild(warning);
      }

      if (notice) showMessage(notice);
      else hideMessage();
    }

    function addFiles(fileListLike) {
      const incoming = Array.from(fileListLike || []);
      if (!incoming.length) return;

      let notice = "";
      if (!syncSupported) {
        selectedFiles = incoming;
      } else {
        const seen = new Set(selectedFiles.map(fileKey));
        let skipped = 0;
        incoming.forEach((file) => {
          const key = fileKey(file);
          if (seen.has(key)) {
            skipped += 1;
            return;
          }
          seen.add(key);
          selectedFiles.push(file);
        });
        if (skipped) notice = "That file is already in the list.";
        syncInput();
      }
      render({ notice });
    }

    function removeFile(index) {
      selectedFiles.splice(index, 1);
      syncInput();
      render();
    }

    input.addEventListener("change", () => {
      const picked = Array.from(input.files || []);
      if (picked.length) addFiles(picked);
    });

    if (addButton) {
      addButton.addEventListener("click", () => input.click());
    }

    dropzone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        input.click();
      }
    });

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
      if (dropped && dropped.length) addFiles(dropped);
    });

    form.addEventListener("submit", (event) => {
      const files = selectedFiles;
      if (files.length < 2) {
        event.preventDefault();
        showMessage(
          files.length === 0
            ? "Choose at least two .txt files to compare."
            : "Add one more .txt file to compare."
        );
        shakeDropzone();
        return;
      }

      if (files.length > maxFiles) {
        event.preventDefault();
        showMessage(`Too many files: choose at most ${maxFiles}.`);
        shakeDropzone();
        return;
      }

      const counts = nameCounts();
      const hasInvalid = files.some((file) => fileProblems(file, counts).length > 0);
      if (hasInvalid) {
        event.preventDefault();
        showMessage("Fix or remove the flagged files before comparing.");
        shakeDropzone();
        return;
      }

      hideMessage();
    });

    render();
  }

  // Animated count-up for the top-match percentage ring.
  const counters = document.querySelectorAll(".count-up[data-target]");
  if (counters.length) {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    counters.forEach((element) => {
      const target = Number(element.dataset.target || "0");
      if (reduceMotion) {
        element.textContent = target.toFixed(1);
        return;
      }

      const duration = 950;
      const startTime = performance.now() + 300;
      const tick = (now) => {
        const elapsed = now - startTime;
        if (elapsed < 0) {
          window.requestAnimationFrame(tick);
          return;
        }
        const progress = Math.min(1, elapsed / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        element.textContent = (target * eased).toFixed(1);
        if (progress < 1) {
          window.requestAnimationFrame(tick);
        } else {
          element.textContent = target.toFixed(1);
        }
      };
      window.requestAnimationFrame(tick);
    });
  }

  // Results are rendered below the upload form; bring them into view after a
  // comparison so the animated summary and ranked pairs are immediately seen.
  const resultsSection = document.querySelector(".results");
  if (resultsSection) {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.requestAnimationFrame(() => {
      resultsSection.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    });
  }
})();
