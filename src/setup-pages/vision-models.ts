export const QWEN_VISION_MODEL = {
    id: 'qwen3-vl-2b-vision',
    mmprojId: 'qwen3-vl-2b-vision-mmproj',
    name: 'Qwen3-VL 2B Instruct',
    ownedBy: 'Qwen',
    repo: 'Qwen/Qwen3-VL-2B-Instruct-GGUF',
    quant: 'Q4_K_M',
    params: '2B',
    sizeMb: 1107409952 / (1024 * 1024),
    mmprojSizeMb: 445053216 / (1024 * 1024),
    defaultFile: 'Qwen3VL-2B-Instruct-Q4_K_M.gguf',
    defaultMmprojFile: 'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf',
};

export const VISION_MODELS = [
    QWEN_VISION_MODEL,
    {
        id: 'smolvlm-256m-vision',
        name: 'SmolVLM 256M Vision',
        ownedBy: 'Hugging Face',
        params: '256M',
        sizeMb: 167,
        mmprojSizeMb: 99,
        defaultFile: 'SmolVLM-256M-Instruct-Q8_0.gguf',
        defaultMmprojFile: 'mmproj-SmolVLM-256M-Instruct-Q8_0.gguf',
    },
] as const;
