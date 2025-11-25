require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = (...args) => import('node-fetch').then(({ default: fetch }) => fetch(...args));
const { ProxyAgent } = require('proxy-agent');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const port = process.env.PORT || 3000;
const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || process.env.ALL_PROXY || process.env.all_proxy;
const proxyAgent = proxyUrl ? new ProxyAgent(proxyUrl) : null;
const uploadDir = path.join(__dirname, 'uploads');
const heroProfiles = new Map();
const weeklyChallenges = [
  {
    id: 'neon-night-01',
    title: '霓虹心跳周',
    description: '围绕霓虹都市夜生活展开，加入电音俱乐部、街头霓虹雨夜等场景。',
    instructions: 'Every scene should highlight neon city nightlife vibes with reflective puddles, synthwave hues, and thumping bass energy. Lean into bold lighting and daring outfits.'
  },
  {
    id: 'campus-spring-02',
    title: '春日校园周',
    description: '聚焦高校社团与花季恋曲，强调樱花、小雨、校园祭等元素。',
    instructions: 'Scenes must take place around university spring festival spaces; infuse cherry blossoms, soft rain, and youthful uniforms. Tone should feel warm, nostalgic, and uplifting.'
  },
  {
    id: 'island-holiday-03',
    title: '海岛度假周',
    description: '写在南方海岛的度假恋情，泳装、日落与海风是关键词。',
    instructions: 'Keep settings on tropical islands with ocean breeze, resort lounges, sunset beaches, and tasteful swimwear aesthetics. Mention sensory details like salty air and warm sand.'
  }
];

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}${ext}`);
  }
});

const upload = multer({ storage });

const getGoogleApiKey = () => {
  const rawKey = process.env.GOOGLE_API_KEY;
  return typeof rawKey === 'string' ? rawKey.trim() : '';
};

const resolveApiKey = (providedKey) => {
  const normalizedProvided = typeof providedKey === 'string' ? providedKey.trim() : '';
  if (normalizedProvided) {
    return normalizedProvided;
  }
  return getGoogleApiKey();
};

const fetchWithProxy = (url, options = {}) => {
  if (!proxyAgent) return fetch(url, options);
  return fetch(url, { ...options, agent: proxyAgent });
};

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(uploadDir));

const buildHeroResponse = (hero, req) => ({
  id: hero.id,
  name: hero.name,
  appearanceDescription: hero.appearanceDescription,
  notes: hero.notes,
  photoUrl: `${req.protocol}://${req.get('host')}/uploads/${hero.photoFilename}`,
  createdAt: hero.createdAt
});

app.get('/', (req, res) => {
  res.send('AI Galgame Backend is running!');
});

app.get('/challenges', (_req, res) => {
  res.json({ challenges: weeklyChallenges });
});

app.post('/heroes', upload.single('photo'), (req, res) => {
  const name = req.body?.name?.trim();
  const appearanceDescription = req.body?.appearanceDescription?.trim() || req.body?.description?.trim();
  const notes = req.body?.notes?.trim() || '';

  if (!name) {
    return res.status(400).json({ error: 'Hero name is required.' });
  }

  if (!appearanceDescription) {
    return res.status(400).json({ error: 'Please describe the hero appearance for storytelling prompts.' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'A hero reference photo is required.' });
  }

  const heroId = crypto.randomUUID();
  const heroData = {
    id: heroId,
    name,
    appearanceDescription,
    notes,
    photoFilename: req.file.filename,
    createdAt: new Date().toISOString()
  };

  heroProfiles.set(heroId, heroData);
  res.status(201).json(buildHeroResponse(heroData, req));
});

app.get('/heroes', (req, res) => {
  const heroes = Array.from(heroProfiles.values()).map((hero) => buildHeroResponse(hero, req));
  res.json({ heroes });
});

app.get('/heroes/:id', (req, res) => {
  const hero = heroProfiles.get(req.params.id);
  if (!hero) {
    return res.status(404).json({ error: 'Hero not found.' });
  }
  res.json(buildHeroResponse(hero, req));
});

app.delete('/heroes/:id', (req, res) => {
  const hero = heroProfiles.get(req.params.id);
  if (!hero) {
    return res.status(404).json({ error: 'Hero not found.' });
  }

  heroProfiles.delete(hero.id);
  const filePath = path.join(uploadDir, hero.photoFilename);
  fs.unlink(filePath, () => {
    // Ignore unlink errors so the API remains responsive.
  });

  res.json({ success: true });
});

app.post('/generate-story', async (req, res) => {
  const apiKey = resolveApiKey(req.body?.apiKey);
  if (!apiKey || apiKey === 'YOUR_API_KEY_HERE') {
    return res.status(500).json({ error: 'API Key is not configured.' });
  }

  const {
    title = '恋爱实习生',
    background,
    heroId,
    heroName,
    heroDescription,
    supportingCharacters,
    customInstructions,
    challengeId,
    challengeTheme
  } = req.body || {};

  const defaultBackground = 'the player is a male intern who just joined a trendy entertainment company. Every scene should feel like an anime romance episode, alternating between office life, neon city nights, and intimate date spots. Keep the dialogue flirty, heartfelt, and a little more sensual/contemporary idol-drama style.';

  let selectedHero = null;
  if (heroId) {
    selectedHero = heroProfiles.get(heroId);
    if (!selectedHero) {
      return res.status(404).json({ error: 'Selected hero does not exist. Please upload again.' });
    }
  }

  const resolvedHeroName = heroName?.trim() || selectedHero?.name || '恋爱实习生';
  const resolvedHeroDescription = heroDescription?.trim() || selectedHero?.appearanceDescription || 'A charismatic yet gentle male intern with idol-drama looks, fashionable streetwear, and soft features.';
  const storyBackground = background?.trim() || defaultBackground;
  const heroPhotoUrl = selectedHero ? `${req.protocol}://${req.get('host')}/uploads/${selectedHero.photoFilename}` : '';
  let challengeNote = '';
  let challengeInstructionText = '';

  if (challengeId) {
    const challenge = weeklyChallenges.find((item) => item.id === challengeId);
    if (!challenge) {
      return res.status(404).json({ error: 'Challenge not found.' });
    }
    challengeNote = `Weekly challenge selected: ${challenge.title} (${challenge.description}).`;
    challengeInstructionText = challenge.instructions;
  } else if (challengeTheme?.trim()) {
    challengeNote = `User-defined challenge theme: ${challengeTheme.trim()}`;
    challengeInstructionText = challengeTheme.trim();
  }

  const normalizedSupportingCharacters = Array.isArray(supportingCharacters)
    ? supportingCharacters
        .map((character, index) => {
          if (!character || (!character.name && !character.description)) return null;
          const customName = character.name?.trim() || `GuestCharacter${index + 1}`;
          const customDescription = character.description?.trim() || character.appearance?.trim();
          if (!customDescription) return null;
          return `- ${customName}: ${customDescription}`;
        })
        .filter(Boolean)
        .join('\n')
    : '';
  const extraInstructionText = customInstructions?.trim() ? `Additional user instructions: ${customInstructions.trim()}` : '';
  const challengeText = challengeInstructionText ? `Challenge directive: ${challengeInstructionText}` : '';

  const prompt = `
    You are a professional romance visual novel writer. Craft a story titled "${title}".
    Background (user provided): ${storyBackground}
    Language: Dialogue/narration in Simplified Chinese, image prompts in English.

    ${challengeNote}

    Hero profile supplied by the player:
    - Name: ${resolvedHeroName}
    - Role: the playable male intern protagonist ("恋爱实习生").
    - Appearance cues: ${resolvedHeroDescription}
    ${heroPhotoUrl ? `- User reference photo URL (for grounding only, do not mention URL back to the user): ${heroPhotoUrl}` : ''}

    ${normalizedSupportingCharacters ? `Supporting characters requested by the user:\n${normalizedSupportingCharacters}\n` : ''}
    ${extraInstructionText}
    ${challengeText}

    Affection system:
    - The relationship affection starts at 0 and must reach 100 to finish.
    - Each scene must specify an integer "affectionBoost" (5-25) describing how much the affection increases when that scene is experienced.
    - The story should always continue generating choices until the accumulated affection >= 100. Only then may a final ending scene appear, with "ending": true and empty choices.

    Requirements:
    - Provide 2-3 named characters (id, name, detailed visual description for illustration prompts). Incorporate the player-selected hero description above.
    - Provide at least 4 connected scenes. Scene IDs must be unique, starting with "start".
    - Each scene must include immersive dialogue, an English "prompt" describing setting + outfits + mood for image generation (lean into fashionable, sensual anime visuals), the "affectionBoost" integer, an optional boolean "ending" flag, and 2 choices (Chinese) that lead to valid target scene IDs. Endings should set "ending": true and have empty choices.
    - Highlight the player's role as "恋爱实习生" and reference him directly ("你" / "实习生").

    JSON Format:
    {
      "title": "${title}",
      "characters": [
        { "id": "char_id", "name": "Name", "description": "Visual description for image generation (English)" }
      ],
      "scenes": {
        "scene_id": {
          "dialogue": "Story text or character dialogue (Chinese)",
          "prompt": "Scene visual description including characters present (English)",
          "affectionBoost": 12,
          "ending": false,
          "choices": [
            { "text": "Choice text (Chinese)", "target": "next_scene_id" }
          ]
        }
      }
    }

    Ensure all targets exist, keep the tone sensual yet tasteful, honor every user-provided constraint above, and never return markdown—ONLY valid JSON.
  `;

  // Use gemini-2.5-pro since gemini-1.5-flash is no longer available on v1beta
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${apiKey}`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }]
  };

  try {
    const response = await fetchWithProxy(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Gemini API Error:', errorText);
      return res.status(response.status).json({ error: 'Gemini API Error', details: errorText });
    }

    const result = await response.json();
    let text = result.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return res.status(500).json({ error: 'No text generated.' });
    }

    // Clean up markdown code blocks if present
    text = text.replace(/```json/g, '').replace(/```/g, '').trim();

    const storyData = JSON.parse(text);
    res.json(storyData);

  } catch (error) {
    console.error('Story Generation Error:', error);
    res.status(500).json({ error: 'Story Generation Failed', details: error.message });
  }
});

app.post('/generate-image', async (req, res) => {
  const { prompt } = req.body;
  const apiKey = resolveApiKey(req.body?.apiKey);

  if (!apiKey || apiKey === 'YOUR_API_KEY_HERE') {
    return res.status(500).json({ error: 'API Key is not configured on the server.' });
  }

  if (!prompt) {
    return res.status(400).json({ error: 'Prompt is required.' });
  }

  const fullPrompt = `masterpiece, best quality, romantic anime illustration, sensual lighting, glossy skin highlights, ${prompt}, couture fashion, cinematic neon rim light`;
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-fast-generate-001:predict?key=${apiKey}`;

  const payload = {
    instances: [{ "prompt": fullPrompt }],
    parameters: { "sampleCount": 1 }
  };

  try {
    const response = await fetchWithProxy(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Google API Error:', response.status, errorText);
      return res.status(response.status).json({ error: `Google API Error: ${response.statusText}`, details: errorText });
    }

    const result = await response.json();
    const base64Data = result.predictions?.[0]?.bytesBase64Encoded;

    if (!base64Data) {
      return res.status(500).json({ error: 'No image data received from AI.' });
    }

    const imageUrl = `data:image/png;base64,${base64Data}`;
    res.json({ imageUrl });

  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

app.listen(port, () => {
  console.log(`Backend server listening at http://localhost:${port}`);
});
