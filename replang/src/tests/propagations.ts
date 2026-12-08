import { app } from "../..";
import { Response } from "../lib/response";
import { Session } from "../models/Session";
import { SafeUser } from "../models/User";
import { expectSuccess } from "./helpers";
const baseUrl = 'http://localhost';


export const createNewUser = async (email: string, lastName: string) => {
    console.log("creating user", email)
    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email,
            password: 'Password123!',
            firstName: 'Test',
            lastName
        })
    }))

    const json = expectSuccess((await res.json()) as Response<{
        user: SafeUser,
        session: Session
    }>)
    
    return {...json.data}
}

export const loginUser = async (email: string, password: string = 'Password123!' ) => {
    const res = await app.request(new Request(`${baseUrl}/api/v1/auth/sign-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            email,
            password,
        }),
    }));
    const json = expectSuccess((await res.json()) as Response<{
        user: SafeUser,
        session: Session
    }>)
    return {...json.data}
}

export const createLanguagePair = async (
    adminSessionId: string, 
    overrides: Partial<{ 
        sourceLang: string; 
        targetLang: string; 
        name: string; 
        maxStructuredLevel: number 
    }> = {}
) => {
    const payload = {
    sourceLang: 'en-US',
    targetLang: 'es-ES',
    name: 'English to Spanish',
    maxStructuredLevel: 3,
    ...overrides,
  };

  const res = await app.request(new Request(`${baseUrl}/api/v1/learning-pairs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminSessionId}`,
    },
    body: JSON.stringify(payload),
  }));

  return expectSuccess((await res.json()) as Response<{ _id: string; name: string; sourceLang: string; targetLang: string; maxStructuredLevel: number; }>).data;
}

export const createItem = async (
  adminSessionId: string,
  langPairId: string,
  overrides: Partial<{
    type: string;
    level: number;
    source: string;
    target: string;
    preReqIds: string[];
    preReqLevelNeed: number;
    description: string;
    mnemonic: string;
    acceptedVariations: {
      target: string[];
      source: string[];
    };
    forms: Array<{ value: string; kind?: string; note?: string }>;
    examples: string[];
    reviewModes: string[];
    audio: Array<{ url: string; speaker: string; dialect: string }>;
    images: Array<{ url: string; alt: string; valid: boolean }>;
    clozes: Array<{
      text: string;
      answer?: string;
      preReqIds?: string[];
    }>;
  }> = {},
) => {
  const payload = {
    type: 'word',
    level: 0,
    source: 'word',
    target: 'palabra',
    preReqIds: [],
    preReqLevelNeed: 0,
    description: undefined,
    mnemonic: undefined,
    acceptedVariations: { target: [], source: [] },
    forms: [],
    examples: [],
    reviewModes: [],
    audio: [],
    images: [],
    clozes: [],
    ...overrides,
  };

  const res = await app.request(new Request(`${baseUrl}/api/v1/items/${langPairId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminSessionId}`,
    },
    body: JSON.stringify(payload),
  }));

  console.log("CreateItem status code:", res.status)

  return expectSuccess((await res.json()) as Response<{
    _id: string;
    type: string;
    source: string;
    target: string;
    languagePairId: string;
    preReqIds: string[];
    level: number;
  }>).data;
};

export const createEachItemType = async (
  adminSessionId: string,
  overrides: Partial<{
    sourceLang: string;
    targetLang: string;
    name: string;
    maxStructuredLevel: number;
  }> = {},
) => {
  const pair = await createLanguagePair(adminSessionId, overrides);

  const first = await createItem(adminSessionId, pair._id, {
    type: 'word',
    source: 'I',
    target: 'yo',
    acceptedVariations: {
      target: ['Yo'],
      source: ['i'],
    },
    reviewModes: ['s2t', 't2s'],
  });

  const second = await createItem(adminSessionId, pair._id, {
    type: 'base',
    source: 'am',
    target: 'soy',
    acceptedVariations: {
      target: ['soy'],
      source: ['am'],
    },
    reviewModes: ['s2t', 't2s'],
  });

  const third = await createItem(adminSessionId, pair._id, {
    type: 'word',
    source: 'tall',
    target: 'alto',
    forms: [
      { value: 'alta', kind: 'feminine' },
    ],
    acceptedVariations: {
      target: ['alto'],
      source: ['tall'],
    },
    reviewModes: ['s2t', 't2s'],
  });

  const phrase = await createItem(adminSessionId, pair._id, {
    type: 'phrase',
    source: 'I am',
    target: 'yo soy',
    preReqIds: [first._id, second._id],
    reviewModes: ['s2t', 't2s'],
    acceptedVariations: {
      target: ['Yo soy'],
      source: ['I am', "I'm"],
    },
  });

  const sentence = await createItem(adminSessionId, pair._id, {
    type: 'sentence',
    source: 'I am tall',
    target: 'Soy alto',
    preReqIds: [first._id, second._id, third._id],
    reviewModes: ['s2t', 't2s', 'a2t'],
    acceptedVariations: {
      target: ['Yo soy alto', 'Soy alto'],
      source: ['I am tall', "I'm tall"],
    },
  });

  return {
    languagePair: pair,
    items: [first, second, third, phrase, sentence],
  };
};