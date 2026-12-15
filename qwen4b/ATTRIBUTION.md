# Training data and model provenance

The reference conversations and new authored scenarios are synthetic Serevo development material. No production user sessions were imported.

Additional everyday English examples are adapted from [Synthetic-Persona-Chat](https://huggingface.co/datasets/google/Synthetic-Persona-Chat/tree/a520ad7f999ca7e6dfdc25fed9f5070bf6f87b42), Pegah Jandaghi, XiangHai Sheng, Xinyi Bai, Jay Pujara and Hakim Sidahmed. [Paper](https://arxiv.org/abs/2312.10007) and [CC BY 4.0 licence](https://creativecommons.org/licenses/by/4.0/). Changes include extracting dialogue windows, removing speaker labels and personas, screening text, splitting by conversation and generating mismatched alternatives. The Syn and New source identifiers correspond to the CSV names in corpus/input-sha.json and the zero-based CSV record index including the header. No endorsement is implied.

The language model is based on Qwen/Qwen3.5-4B, revision 851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a. The deployment base is Unsloth Qwen3.5-4B Q4_K_M, revision e87f176479d0855a907a41277aca2f8ee7a09523. The modified binary includes the GGUF header and final-block Q8 tensors merged with the Serevo LoRA weights. See LICENSE for the Apache 2.0 model terms. The data licence above applies separately.
