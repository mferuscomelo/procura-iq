import os
import json
import base64
import mimetypes
from pathlib import Path
from openai import OpenAI


def extract_ingredients_from_image(image_path: str) -> list[str]:
    client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

    path = Path(image_path)
    if not path.exists():
        raise FileNotFoundError(f"File not found: {image_path}")

    mime_type, _ = mimetypes.guess_type(path)
    if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise ValueError("Supported image types: jpeg, png, webp")

    with open(path, "rb") as f:
        image_b64 = base64.b64encode(f.read()).decode("utf-8")

    response = client.responses.create(
        model="gpt-5.4",
        input=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_text",
                        "text": (
                            "Extract only the ingredient list from this product label image. "
                            "The text may be in German or English. "
                            "Look for sections such as Ingredients, Ingredient list, Zutaten, Zutatenliste. "
                            "Return valid JSON only in exactly this format: "
                            '{"ingredients":["item 1","item 2"]}. '
                            "Do not include explanations. "
                            "Do not include nutrition facts, dosage instructions, headings, or extra fields. "
                            "Split the ingredients into separate list items. "
                            "Preserve original wording as closely as possible. "
                            "If no ingredients are visible, return {'ingredients':[]}. "
                            "Keep text in parentheses with the ingredient it belongs to."
                        ),
                    },
                    {
                        "type": "input_image",
                        "image_url": f"data:{mime_type};base64,{image_b64}",
                    },
                ],
            }
        ],
    )

    raw_text = response.output_text.strip()

    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError as e:
        raise ValueError(f"Model did not return valid JSON: {raw_text}") from e

    ingredients = data.get("ingredients", [])
    if not isinstance(ingredients, list):
        raise ValueError(f"Unexpected response format: {data}")

    cleaned = []
    for item in ingredients:
        if isinstance(item, str):
            item = item.strip()
            if item:
                cleaned.append(item)

    return cleaned


if __name__ == "__main__":
    image_path = "data/test.PNG"
    ingredients = extract_ingredients_from_image(image_path)
    print(ingredients)
