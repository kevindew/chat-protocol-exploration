import os

from strands.models import Model


def load_model() -> Model:
    """The scripted model, unless CHAT_MODEL is `bedrock`.

    The scripted model needs no AWS account and answers the same way every
    time, like the mock API. Bedrock tries the tools with a real model.
    """
    if os.getenv("CHAT_MODEL") == "bedrock":
        from strands.models.bedrock import BedrockModel

        return BedrockModel(model_id="global.anthropic.claude-sonnet-5-5")

    from model.scripted import ScriptedModel

    return ScriptedModel()
