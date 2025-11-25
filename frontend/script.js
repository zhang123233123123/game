// --- DOM 元素缓存 ---
const dom = {
    bgImage: document.getElementById('bg-image'),
    startScreen: document.getElementById('start-screen'),
    startBtn: document.getElementById('start-btn'),
    initStatus: document.getElementById('init-status'),
    startWarning: document.getElementById('start-warning'),
    apiKeyInput: document.getElementById('api-key-input'),
    saveApiKeyBtn: document.getElementById('save-api-key-btn'),
    clearApiKeyBtn: document.getElementById('clear-api-key-btn'),
    apiKeyStatus: document.getElementById('api-key-status'),
    avatarInput: document.getElementById('avatar-input'),
    avatarPreview: document.getElementById('avatar-preview'),
    avatarPreviewWrapper: document.getElementById('avatar-preview-wrapper'),
    gameUI: document.getElementById('game-ui'),
    storyText: document.getElementById('story-text'),
    choiceContainer: document.getElementById('choice-container'),
    loadingIndicator: document.getElementById('loading-indicator'),
    cursor: document.getElementById('cursor'),
    characterName: document.getElementById('character-name'),
    protagonistPanel: document.getElementById('protagonist-panel'),
    protagonistAvatar: document.getElementById('protagonist-avatar'),
    affectionValue: document.getElementById('affection-value'),
    affectionBarFill: document.getElementById('affection-bar-fill'),
    stopBtn: document.getElementById('stop-btn'),
};

const API_BASE = window.location.hostname === 'localhost'
    ? 'http://localhost:3000'
    : 'http://152.42.172.247:3000';
const AFFECTION_MAX = 100;
let STORY_DATA = null;
let typeWriterInterval = null;
let affectionScore = 0;
let isGameActive = false;
let sceneRequestId = 0;
const AvatarManager = {
    objectUrl: null,
    imageUrl: null,
    setFile(file) {
        if (!file) return;
        if (this.objectUrl) {
            URL.revokeObjectURL(this.objectUrl);
        }
        this.objectUrl = URL.createObjectURL(file);
        this.imageUrl = this.objectUrl;
        UI.updateAvatarPreview(this.imageUrl);
        UI.setProtagonistAvatar(this.imageUrl);
        UI.showStartWarning(null);
    },
    hasImage() {
        return Boolean(this.imageUrl);
    }
};

const ApiKeyManager = {
    storageKey: 'love-internship-google-api-key',
    value: '',
    init() {
        try {
            const saved = localStorage.getItem(this.storageKey);
            if (saved) {
                this.value = saved;
                if (dom.apiKeyInput) {
                    dom.apiKeyInput.value = saved;
                }
                UI.showApiKeyStatus('已从本地加载 API Key');
            }
        } catch (error) {
            console.error('加载 API Key 失败', error);
        }
    },
    setValue(newValue) {
        const normalized = (newValue || '').trim();
        this.value = normalized;
        if (normalized) {
            localStorage.setItem(this.storageKey, normalized);
            if (dom.apiKeyInput) {
                dom.apiKeyInput.value = normalized;
            }
            UI.showApiKeyStatus('API Key 已保存', 'success');
        } else {
            localStorage.removeItem(this.storageKey);
            if (dom.apiKeyInput) {
                dom.apiKeyInput.value = '';
            }
            UI.showApiKeyStatus('API Key 已清空', 'warning');
        }
    },
    getValue() {
        return this.value;
    },
    hasKey() {
        return Boolean(this.value);
    }
};

window.addEventListener('beforeunload', () => {
    if (AvatarManager.objectUrl) {
        URL.revokeObjectURL(AvatarManager.objectUrl);
    }
});

// --- 游戏引擎 ---
const GameEngine = {
    init() {
        dom.startBtn.onclick = () => this.startNewGame();
        dom.avatarInput?.addEventListener('change', (event) => {
            const file = event.target.files?.[0];
            if (file) {
                AvatarManager.setFile(file);
            }
        });
        dom.saveApiKeyBtn?.addEventListener('click', () => {
            ApiKeyManager.setValue(dom.apiKeyInput?.value || '');
        });
        dom.clearApiKeyBtn?.addEventListener('click', () => {
            ApiKeyManager.setValue('');
        });
        dom.apiKeyInput?.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                ApiKeyManager.setValue(dom.apiKeyInput?.value || '');
            }
        });
        dom.stopBtn?.addEventListener('click', () => {
            this.resetGame('SESSION TERMINATED BY USER');
        });
    },

    async startNewGame() {
        if (!ApiKeyManager.hasKey()) {
            UI.showStartWarning('请输入有效的 Google API Key');
            return;
        }
        if (!AvatarManager.hasImage()) {
            UI.showStartWarning('请先上传男主的照片');
            return;
        }

        if (isGameActive) return;
        UI.showStartWarning(null);
        affectionScore = 0;
        isGameActive = true;
        sceneRequestId++;
        UI.updateAffection(affectionScore);
        UI.toggleStopButton(true);
        UI.showSystemStatus('>>> ACCESSING NEURAL NETWORK...');

        dom.startBtn.classList.add('hidden');
        dom.initStatus.classList.remove('hidden');
        dom.initStatus.classList.remove('text-red-500');
        UI.setProtagonistAvatar(AvatarManager.imageUrl);

        try {
            const response = await fetch(`${API_BASE}/generate-story`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ apiKey: ApiKeyManager.getValue() })
            });
            if (!response.ok) throw new Error("Story generation failed");

            const storyJson = await response.json();
            STORY_DATA = storyJson.scenes;

            console.log('Story Generated:', storyJson);

            dom.startScreen.classList.add('opacity-0', 'pointer-events-none');
            setTimeout(() => {
                dom.startScreen.classList.add('hidden');
                dom.gameUI.classList.remove('hidden');
                void dom.gameUI.offsetWidth;
                dom.gameUI.classList.remove('opacity-0');
            }, 700);

            this.loadScene('start');

        } catch (error) {
            console.error(error);
            isGameActive = false;
            UI.toggleStopButton(false);
            UI.showSystemStatus('SYSTEM ERROR: CONNECTION FAILED', 'error');
            dom.startBtn.classList.remove('hidden');
        }
    },

    async loadScene(sceneId) {
        if (!isGameActive || !STORY_DATA) return;
        const scene = STORY_DATA[sceneId];
        if (!scene) return;

        UI.showChoices(null);
        UI.showLoading(true);

        let displayText = scene.dialogue || '';
        let charName = '';
        const colonIndex = displayText.indexOf('：');
        if (colonIndex > -1 && colonIndex < 10) {
            charName = displayText.substring(0, colonIndex);
            displayText = displayText.substring(colonIndex + 1);
        } else {
            const enColonIndex = displayText.indexOf(':');
            if (enColonIndex > -1 && enColonIndex < 10) {
                charName = displayText.substring(0, enColonIndex);
                displayText = displayText.substring(enColonIndex + 1);
            }
        }

        UI.setCharacterName(charName);

        const localToken = ++sceneRequestId;
        const affectionGain = Number(scene.affectionBoost ?? scene.affection ?? 0);
        const safeGain = Number.isFinite(affectionGain) ? affectionGain : 0;
        affectionScore = Math.min(AFFECTION_MAX, affectionScore + Math.max(0, safeGain));
        UI.updateAffection(affectionScore);
        const reachedMax = affectionScore >= AFFECTION_MAX || scene.ending === true;

        UI.typeText(displayText, () => {
            if (reachedMax) {
                UI.showChoices([
                    { text: '好感度满格 · 重新开始', target: '__restart__' }
                ]);
            } else {
                UI.showChoices(scene.choices);
            }
        });

        try {
            const imageUrl = await AI.generateImage(scene.prompt);
            if (localToken === sceneRequestId && isGameActive) {
                UI.setBackground(imageUrl);
            }
        } catch (error) {
            console.error('Image gen failed', error);
        } finally {
            if (localToken === sceneRequestId) {
                UI.showLoading(false);
            }
        }
    },

    handleChoice(target) {
        if (target === '__restart__') {
            this.resetGame('恋爱实习生：好感度达成，点击重新开始');
            return;
        }
        if (!target) return;
        this.loadScene(target);
    },

    resetGame(message) {
        STORY_DATA = null;
        isGameActive = false;
        sceneRequestId++;
        affectionScore = 0;
        UI.updateAffection(affectionScore);
        UI.toggleStopButton(false);
        UI.showChoices(null);
        UI.showLoading(false);
        UI.showStartWarning(null);

        dom.gameUI.classList.add('opacity-0');
        setTimeout(() => {
            dom.gameUI.classList.add('hidden');
        }, 400);

        dom.startScreen.classList.remove('hidden');
        void dom.startScreen.offsetWidth;
        dom.startScreen.classList.remove('opacity-0', 'pointer-events-none');
        dom.startBtn.classList.remove('hidden');
        UI.showSystemStatus(message || '>>> READY FOR NEXT SIMULATION');
    }
};

// --- UI 管理器 ---
const UI = {
    updateAvatarPreview(url) {
        if (!url) {
            dom.avatarPreviewWrapper?.classList.add('hidden');
            return;
        }
        dom.avatarPreviewWrapper?.classList.remove('hidden');
        dom.avatarPreview.src = url;
    },

    showStartWarning(message) {
        if (!dom.startWarning) return;
        if (!message) {
            dom.startWarning.classList.add('hidden');
            dom.startWarning.textContent = '';
            return;
        }
        dom.startWarning.textContent = message;
        dom.startWarning.classList.remove('hidden');
    },

    updateAffection(value) {
        if (!dom.affectionValue || !dom.affectionBarFill) return;
        const clamped = Math.max(0, Math.min(AFFECTION_MAX, Math.round(value)));
        dom.affectionValue.textContent = `${clamped} / ${AFFECTION_MAX}`;
        dom.affectionBarFill.style.width = `${(clamped / AFFECTION_MAX) * 100}%`;
        dom.affectionBarFill.classList.toggle('maxed', clamped >= AFFECTION_MAX);
    },

    toggleStopButton(isEnabled) {
        if (!dom.stopBtn) return;
        dom.stopBtn.disabled = !isEnabled;
    },

    showSystemStatus(message, tone = 'normal') {
        if (!dom.initStatus) return;
        if (!message) {
            dom.initStatus.classList.add('hidden');
            return;
        }
        dom.initStatus.textContent = message;
        dom.initStatus.classList.remove('hidden');
        dom.initStatus.classList.remove('text-red-500');
        if (tone === 'error') {
            dom.initStatus.classList.add('text-red-500');
        }
    },

    showApiKeyStatus(message, tone = 'normal') {
        if (!dom.apiKeyStatus) return;
        dom.apiKeyStatus.textContent = message || '';
        dom.apiKeyStatus.classList.remove('text-green-400', 'text-yellow-300', 'text-red-400');
        if (tone === 'success') {
            dom.apiKeyStatus.classList.add('text-green-400');
        } else if (tone === 'warning') {
            dom.apiKeyStatus.classList.add('text-yellow-300');
        } else if (tone === 'error') {
            dom.apiKeyStatus.classList.add('text-red-400');
        }
    },

    showLoading(isLoading) {
        if (isLoading) {
            dom.loadingIndicator.classList.remove('hidden');
        } else {
            dom.loadingIndicator.classList.add('hidden');
        }
    },

    setBackground(imageUrl) {
        // 创建一个新的 Image 对象来预加载
        const img = new Image();
        img.src = imageUrl;
        img.onload = () => {
            // 图片加载完成后，淡入切换
            dom.bgImage.style.opacity = 0; // 先淡出旧图
            setTimeout(() => {
                dom.bgImage.src = imageUrl;
                dom.bgImage.style.opacity = 0.6; // 淡入新图 (保持 opacity-60)
            }, 500); // 等待淡出动画
        };
    },

    setCharacterName(name) {
        if (name) {
            dom.characterName.textContent = name;
            dom.characterName.classList.remove('hidden');
        } else {
            dom.characterName.classList.add('hidden');
        }
    },

    setProtagonistAvatar(url) {
        if (!dom.protagonistPanel || !dom.protagonistAvatar) return;
        if (!url) {
            dom.protagonistPanel.classList.add('hidden');
            return;
        }
        dom.protagonistAvatar.src = url;
        dom.protagonistPanel.classList.remove('hidden');
    },

    typeText(text, onComplete) {
        // 清除之前的打字机
        if (typeWriterInterval) clearInterval(typeWriterInterval);

        dom.storyText.textContent = '';
        dom.cursor.classList.remove('hidden');

        let i = 0;
        const speed = 30; // 打字速度 (ms)

        typeWriterInterval = setInterval(() => {
            if (i < text.length) {
                dom.storyText.textContent += text.charAt(i);
                i++;
            } else {
                clearInterval(typeWriterInterval);
                dom.cursor.classList.add('hidden');
                if (onComplete) onComplete();
            }
        }, speed);
    },

    showChoices(choices) {
        dom.choiceContainer.innerHTML = '';
        dom.choiceContainer.classList.remove('opacity-100');
        dom.choiceContainer.classList.add('opacity-0');

        if (!Array.isArray(choices) || choices.length === 0) return;

        choices.forEach(option => {
            const button = document.createElement('button');
            button.className = 'choice-btn rounded-lg text-lg font-medium';
            const label = option?.text || '继续';
            button.innerHTML = `<span class="opacity-80 group-hover:opacity-100">${label}</span>`;
            button.onclick = () => {
                GameEngine.handleChoice(option?.target);
            };
            dom.choiceContainer.appendChild(button);
        });

        // 淡入选项
        setTimeout(() => {
            dom.choiceContainer.classList.remove('opacity-0');
            dom.choiceContainer.classList.add('opacity-100');
        }, 100);
    }
};

// --- AI 模块 (复用之前的逻辑) ---
const AI = {
    async generateImage(prompt) {
        // 简单的缓存机制，避免重复生成相同的 prompt (可选)
        // ...

        const apiUrl = `${API_BASE}/generate-image`;
        try {
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt, apiKey: ApiKeyManager.getValue() })
            });
            if (!response.ok) throw new Error("API Error");
            const result = await response.json();
            return result.imageUrl;
        } catch (e) {
            console.error(e);
            return 'https://images.unsplash.com/photo-1620641788421-7a1c342ea42e?q=80&w=1974&auto=format&fit=crop'; // Fallback image
        }
    }
};

ApiKeyManager.init();
GameEngine.init();
