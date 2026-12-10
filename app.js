"use strict";

const STORAGE_KEY = "girassois-de-lena.books.v1";
const PROFILE_KEY = "girassois-de-lena.profile.v1";
const AI_ENDPOINT_META = document.querySelector('meta[name="ai-endpoint"]');

const form = document.querySelector("#story-form");
const editorSection = document.querySelector("#editor-section");
const editor = document.querySelector("#story-editor");
const saveStatus = document.querySelector("#save-status");
const generateButton = form.querySelector('button[type="submit"]');
const generationStatus = document.querySelector("#generation-status");
const bookGenerationStatus = document.querySelector("#book-generation-status");
const aiConsent = document.querySelector("#ai-consent");
const toast = document.querySelector("#toast");
const imageInput = document.querySelector("#reference-images");
const imagePreviewList = document.querySelector("#image-preview-list");
const imageCount = document.querySelector("#image-count");
const bookGrid = document.querySelector("#book-grid");
const emptyLibrary = document.querySelector("#empty-library");
const sortBooks = document.querySelector("#sort-books");
const deleteDialog = document.querySelector("#delete-dialog");
let referenceImages = [];
let currentBookId = null;
let toastTimer;
let pendingDeleteId = null;
const AI_TEXT_FIELDS = [
  "title",
  "rating",
  "genre",
  "year",
  "setting",
  "characters",
  "appearance",
  "secondaryCharacters",
  "secondarySettings",
  "context",
  "twist",
  "twistDetail",
];

const pageElements = {
  home: document.querySelector("#home-page"),
  create: document.querySelector("#create-page"),
  book: document.querySelector("#book-page"),
  history: document.querySelector("#history-page"),
};

function readBooks() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter(isBook) : [];
  } catch (error) {
    console.error("Não foi possível ler a biblioteca salva.", error);
    showToast("Não foi possível acessar a biblioteca salva neste navegador.");
    return [];
  }
}

function isBook(value) {
  return value && typeof value.id === "string" && typeof value.title === "string" &&
    typeof value.story === "string" && typeof value.updatedAt === "string";
}

function writeBooks(books) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
    return true;
  } catch (error) {
    console.error("Não foi possível salvar a biblioteca.", error);
    showToast("Não foi possível salvar. Remova algumas imagens ou libere espaço no navegador.");
    return false;
  }
}

function getProfile() {
  try {
    return localStorage.getItem(PROFILE_KEY) || "";
  } catch (error) {
    console.error("Não foi possível ler o perfil local.", error);
    return "";
  }
}

function navigateTo(pageName) {
  const page = pageElements[pageName];
  if (!page) return;
  Object.entries(pageElements).forEach(([name, element]) => {
    const active = name === pageName;
    element.classList.toggle("active", active);
    element.setAttribute("aria-hidden", String(!active));
  });
  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.page === pageName);
  });
  if (pageName === "history") renderBooks();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-page]").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    if (button.dataset.page === "create" && !button.hasAttribute("data-preserve-book")) startNewBook();
    navigateTo(button.dataset.page);
  });
});

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3300);
}

function updateProfileUI() {
  const name = getProfile();
  const greeting = document.querySelector("#profile-greeting");
  const cardTitle = document.querySelector("#profile-card-title");
  const cardDescription = document.querySelector("#profile-card-description");
  const toggle = document.querySelector("#profile-toggle");
  greeting.textContent = name ? `Olá, ${name}` : "";
  cardTitle.textContent = name ? `Seu espaço, ${name}` : "Escreva no seu ritmo";
  cardDescription.textContent = name
    ? "Seu perfil é local e seus livros continuam neste navegador."
    : "Sem conta? Tudo bem. Suas histórias ficam salvas neste navegador.";
  toggle.textContent = name ? "Editar perfil" : "Criar perfil local";
}

document.querySelector("#profile-toggle").addEventListener("click", () => {
  const profileForm = document.querySelector("#profile-form");
  profileForm.classList.toggle("hidden");
  if (!profileForm.classList.contains("hidden")) {
    const input = document.querySelector("#profile-name");
    input.value = getProfile();
    input.focus();
  }
});

document.querySelector("#profile-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.querySelector("#profile-name").value.trim();
  if (!name) return;
  try {
    localStorage.setItem(PROFILE_KEY, name);
    updateProfileUI();
    document.querySelector("#profile-form").classList.add("hidden");
    showToast("Perfil local atualizado.");
  } catch (error) {
    console.error("Não foi possível salvar o perfil.", error);
    showToast("Não foi possível salvar o perfil neste navegador.");
  }
});

function renderImagePreviews() {
  imagePreviewList.replaceChildren();
  referenceImages.forEach((image, index) => {
    const wrapper = document.createElement("div");
    wrapper.className = "image-preview";
    const preview = document.createElement("img");
    preview.src = image;
    preview.alt = `Imagem de referência ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "image-remove";
    remove.setAttribute("aria-label", `Remover imagem ${index + 1}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      referenceImages.splice(index, 1);
      renderImagePreviews();
    });
    wrapper.append(preview, remove);
    imagePreviewList.append(wrapper);
  });
  imageCount.textContent = `${referenceImages.length} / 5`;
}

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem selecionada."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("O arquivo selecionado não pôde ser aberto como imagem."));
      image.onload = () => {
        const maxDimension = 1000;
        const ratio = Math.min(1, maxDimension / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * ratio);
        canvas.height = Math.round(image.height * ratio);
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Este navegador não conseguiu processar a imagem."));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.76));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function addImageFiles(files) {
  const incoming = Array.from(files);
  for (const file of incoming) {
    if (referenceImages.length >= 5) {
      showToast("Você pode adicionar no máximo cinco imagens.");
      break;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      showToast(`${file.name}: escolha uma imagem JPEG, PNG ou WebP.`);
      continue;
    }
    if (file.size > 3 * 1024 * 1024) {
      showToast(`${file.name}: o tamanho máximo por imagem é 3 MB.`);
      continue;
    }
    try {
      referenceImages.push(await resizeImage(file));
      renderImagePreviews();
    } catch (error) {
      console.error("Falha ao processar imagem de referência.", error);
      showToast(error.message);
    }
  }
  imageInput.value = "";
}

imageInput.addEventListener("change", () => addImageFiles(imageInput.files));

const uploadArea = document.querySelector("#upload-area");
["dragenter", "dragover"].forEach((type) => uploadArea.addEventListener(type, (event) => {
  event.preventDefault();
  uploadArea.classList.add("dragging");
}));
["dragleave", "drop"].forEach((type) => uploadArea.addEventListener(type, (event) => {
  event.preventDefault();
  uploadArea.classList.remove("dragging");
}));
uploadArea.addEventListener("drop", (event) => {
  if (event.dataTransfer?.files) addImageFiles(event.dataTransfer.files);
});

function formValues() {
  return Object.fromEntries(new FormData(form).entries());
}

async function requestStory(values) {
  const configuredEndpoint = AI_ENDPOINT_META.content.trim();
  if (!configuredEndpoint) {
    throw new Error("A conexão com o Gemini ainda não foi configurada. Defina o endereço do Worker no app.");
  }

  let endpoint;
  try {
    endpoint = new URL(configuredEndpoint);
  } catch {
    throw new Error("O endereço configurado para a IA é inválido.");
  }
  if (endpoint.protocol !== "https:") {
    throw new Error("A conexão com a IA precisa usar HTTPS.");
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        book: Object.fromEntries(AI_TEXT_FIELDS.map((field) => [field, values[field] || ""])),
        consent: document.querySelector("#ai-consent").checked,
      }),
    });
  } catch (error) {
    console.error("Falha na conexão com o servidor de IA.", error);
    throw new Error("Não foi possível conectar ao servidor de IA. Confira a URL, o CORS e sua conexão.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("O serviço de IA retornou uma resposta inválida.");
  }
  if (!response.ok) {
    throw new Error(typeof result.error === "string" ? result.error : "Não foi possível gerar a história.");
  }
  if (typeof result.story !== "string" || !result.story.trim()) {
    throw new Error("A IA não retornou um texto. Tente gerar novamente.");
  }
  return result.story.trim();
}

function setGenerating(button, isGenerating) {
  button.disabled = isGenerating;
  button.setAttribute("aria-busy", String(isGenerating));
  if (button === generateButton) {
    button.classList.toggle("is-loading", isGenerating);
  }
  const status = button === generateButton ? generationStatus : bookGenerationStatus;
  if (isGenerating) {
    status.textContent = "A IA está desenvolvendo sua história. Isso pode levar alguns instantes...";
  }
}

function confirmAiConsent(button, returnToForm = false) {
  if (aiConsent.checked) return true;
  const status = button === generateButton ? generationStatus : bookGenerationStatus;
  const message = "Para gerar, confirme o envio do texto ao Gemini.";
  status.textContent = message;
  if (returnToForm) {
    generationStatus.textContent = message;
    navigateTo("create");
    aiConsent.focus();
  }
  showToast(message);
  return false;
}

function startNewBook() {
  form.reset();
  generationStatus.textContent = "";
  bookGenerationStatus.textContent = "";
  currentBookId = null;
  referenceImages = [];
  renderImagePreviews();
  editorSection.classList.add("hidden");
  editor.value = "";
  saveStatus.textContent = "Rascunho ainda não salvo";
  saveStatus.classList.remove("saved");
  updateWordCount();
}

function updateBookPresentation(values) {
  const profileName = getProfile();
  document.querySelector("#book-title").textContent = values.title.trim() || "Sua história";
  document.querySelector("#book-byline").textContent = profileName ? `uma história de ${profileName}` : "uma história em construção";
  document.querySelector("#book-cover-meta").textContent = [values.genre, values.rating, values.year].filter(Boolean).join(" · ");
  document.querySelector("#book-characters").textContent = values.characters.trim() || "Ainda não informado.";
  document.querySelector("#book-appearance").textContent = values.appearance.trim() || "Ainda não informado.";
  document.querySelector("#book-secondary-characters").textContent = values.secondaryCharacters?.trim() || "Nenhum personagem secundário informado.";
  document.querySelector("#book-setting").textContent = values.setting.trim() || "Ainda não informado.";
  document.querySelector("#book-secondary-settings").textContent = values.secondarySettings?.trim() || "Nenhum cenário secundário informado.";
}

function populateEditor(story, bookId = null, values = formValues()) {
  currentBookId = bookId;
  editor.value = story;
  editorSection.classList.remove("hidden");
  updateBookPresentation(values);
  navigateTo("book");
  updateWordCount();
  saveStatus.textContent = bookId ? "Alterações ainda não salvas" : "Rascunho ainda não salvo";
  saveStatus.classList.remove("saved");
}

function updateWordCount() {
  const count = editor.value.trim() ? editor.value.trim().split(/\s+/).length : 0;
  document.querySelector("#word-count").textContent = `${count} ${count === 1 ? "palavra" : "palavras"}`;
  if (currentBookId) {
    saveStatus.textContent = "Alterações ainda não salvas";
    saveStatus.classList.remove("saved");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  if (!confirmAiConsent(generateButton)) {
    aiConsent.focus();
    return;
  }
  const values = formValues();
  setGenerating(generateButton, true);
  try {
    const story = await requestStory(values);
    generationStatus.textContent = "";
    populateEditor(story, currentBookId, values);
  } catch (error) {
    console.error("Não foi possível gerar a história com a IA.", error);
    generationStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    setGenerating(generateButton, false);
  }
});

document.querySelector("#regenerate-button").addEventListener("click", async (event) => {
  if (!form.reportValidity()) {
    navigateTo("create");
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (!confirmAiConsent(event.currentTarget, true)) return;
  const values = formValues();
  const button = event.currentTarget;
  setGenerating(button, true);
  try {
    const story = await requestStory(values);
    bookGenerationStatus.textContent = "";
    populateEditor(story, currentBookId, values);
    showToast("Uma nova versão da história está pronta.");
  } catch (error) {
    console.error("Não foi possível gerar outra versão.", error);
    generationStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    setGenerating(button, false);
  }
});

function saveCurrentBook() {
  if (!form.reportValidity()) {
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const values = formValues();
  const books = readBooks();
  const existingIndex = books.findIndex((book) => book.id === currentBookId);
  const now = new Date().toISOString();
  const book = {
    id: currentBookId || crypto.randomUUID(),
    title: values.title.trim(),
    rating: values.rating,
    genre: values.genre,
    year: values.year.trim(),
    setting: values.setting.trim(),
    characters: values.characters.trim(),
    appearance: values.appearance.trim(),
    secondaryCharacters: values.secondaryCharacters.trim(),
    secondarySettings: values.secondarySettings.trim(),
    context: values.context.trim(),
    twist: values.twist,
    twistDetail: values.twistDetail.trim(),
    images: referenceImages,
    story: editor.value,
    createdAt: existingIndex >= 0 ? books[existingIndex].createdAt : now,
    updatedAt: now,
  };
  if (existingIndex >= 0) books[existingIndex] = book;
  else books.unshift(book);
  if (!writeBooks(books)) return;
  currentBookId = book.id;
  saveStatus.textContent = "Salvo na sua biblioteca";
  saveStatus.classList.add("saved");
  renderBooks();
  showToast("Livro salvo na sua biblioteca.");
}

document.querySelector("#save-book-button").addEventListener("click", saveCurrentBook);
editor.addEventListener("input", updateWordCount);
sortBooks.addEventListener("change", renderBooks);

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data desconhecida";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function makeBookCard(book) {
  const card = document.createElement("article");
  card.className = "book-card";
  const top = document.createElement("div");
  top.className = "book-card-top";
  const category = document.createElement("span");
  category.className = "book-category";
  category.textContent = book.genre;
  const date = document.createElement("time");
  date.className = "book-date";
  date.dateTime = book.updatedAt;
  date.textContent = formatDate(book.updatedAt);
  top.append(category, date);
  const title = document.createElement("h2");
  title.textContent = book.title;
  const meta = document.createElement("div");
  meta.className = "book-meta";
  meta.textContent = `${book.rating} · ${book.year}`;
  const excerpt = document.createElement("p");
  excerpt.className = "book-excerpt";
  excerpt.textContent = book.story;
  const actions = document.createElement("div");
  actions.className = "book-card-actions";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "book-edit";
  edit.textContent = "Continuar escrevendo →";
  edit.addEventListener("click", () => openBook(book.id));
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "book-delete";
  remove.textContent = "Apagar";
  remove.setAttribute("aria-label", `Apagar ${book.title}`);
  remove.addEventListener("click", () => {
    pendingDeleteId = book.id;
    deleteDialog.showModal();
  });
  actions.append(edit, remove);
  card.append(top, title, meta, excerpt, actions);
  return card;
}

function renderBooks() {
  const books = readBooks();
  books.sort((first, second) => sortBooks.value === "alphabetical"
    ? first.title.localeCompare(second.title, "pt-BR", { sensitivity: "base" })
    : new Date(second.updatedAt).getTime() - new Date(first.updatedAt).getTime());
  bookGrid.replaceChildren(...books.map(makeBookCard));
  bookGrid.classList.toggle("hidden", books.length === 0);
  emptyLibrary.classList.toggle("hidden", books.length !== 0);
  document.querySelector("#library-count").textContent = `${books.length} ${books.length === 1 ? "história" : "histórias"}`;
  document.querySelector("#nav-count").textContent = String(books.length);
}

function openBook(id) {
  const book = readBooks().find((item) => item.id === id);
  if (!book) {
    showToast("Este livro não foi encontrado na biblioteca.");
    return;
  }
  form.elements.title.value = book.title;
  form.elements.rating.value = book.rating;
  form.elements.genre.value = book.genre;
  form.elements.year.value = book.year;
  form.elements.setting.value = book.setting;
  form.elements.characters.value = book.characters;
  form.elements.appearance.value = book.appearance;
  form.elements.secondaryCharacters.value = book.secondaryCharacters || "";
  form.elements.secondarySettings.value = book.secondarySettings || "";
  form.elements.context.value = book.context;
  form.elements.twist.value = book.twist;
  form.elements.twistDetail.value = book.twistDetail || "";
  generationStatus.textContent = "";
  bookGenerationStatus.textContent = "";
  referenceImages = Array.isArray(book.images) ? book.images : [];
  renderImagePreviews();
  populateEditor(book.story, book.id, book);
}

document.querySelector("#confirm-delete").addEventListener("click", () => {
  const books = readBooks().filter((book) => book.id !== pendingDeleteId);
  if (writeBooks(books)) {
    if (currentBookId === pendingDeleteId) {
      currentBookId = null;
      editorSection.classList.add("hidden");
    }
    renderBooks();
    showToast("Livro removido da sua biblioteca.");
  }
  pendingDeleteId = null;
  deleteDialog.close();
});

document.querySelector("#cancel-delete").addEventListener("click", () => {
  pendingDeleteId = null;
  deleteDialog.close();
});
deleteDialog.addEventListener("click", (event) => {
  if (event.target === deleteDialog) {
    pendingDeleteId = null;
    deleteDialog.close();
  }
});

updateProfileUI();
renderBooks();
