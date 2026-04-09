import requests

webhook_url = "https://n8n.mferuscomelo.com/webhook/671c2dfe-e0e1-4cc3-8d83-e4a9a7e1a1f7"  # use Test or Production URL from the Webhook node

headers = {
    "Authorization": "a8766fc0-e9bc-45da-b84a-d70d39739e67"  # or whatever header name/value you configured in n8n
}

payload = {
    "to": "procuraiq.supplier@protonmail.com",
    "supplier_name": "Ingredion",
    "product_id": "270322",
    "product_name": "GLYSTAR A-31 Polyol Solution",
}

response = requests.post(webhook_url, headers=headers, json=payload)

print(response.status_code)
print(response.text)
