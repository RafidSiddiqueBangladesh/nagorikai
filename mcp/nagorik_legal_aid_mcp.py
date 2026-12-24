#!/usr/bin/env python3
"""
nagorik_legal_aid_mcp.py
Model Context Protocol (MCP) JSON-RPC 2.0 server implemented in Python 3 (stdlib only)
exposing verified Bangladesh legal-aid information, rights summaries, legal-aid offices,
emergency contacts, and plain-language legal term explanations.

Transports:
  - stdio (default):   python3 mcp/nagorik_legal_aid_mcp.py
  - Streamable HTTP:   python3 mcp/nagorik_legal_aid_mcp.py --http --port 3002
"""

from __future__ import annotations

import argparse
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

SERVER_NAME = "nagorik-legal-aid-mcp"
SERVER_VERSION = "1.0.0"

LEGAL_AID_RESOURCES = [
    {
        "id": "nlaso-free-aid",
        "topic": "Free Legal Aid (NLASO)",
        "topic_bn": "বিনামূল্যে সরকারি আইনি সহায়তা (NLASO)",
        "summary": "National Legal Aid Services Organization provides free legal counsel, mediation, and court representation for eligible low-income citizens, women, children, and persons with disabilities.",
        "helpline": "16430",
        "official_url": "https://nlaso.gov.bd",
    },
    {
        "id": "general-diary-gd",
        "topic": "General Diary (GD)",
        "topic_bn": "সাধারণ ডায়েরি (জিডি)",
        "summary": "File an online or Thana General Diary for lost documents (NID, passport, certificates), threats, or safety concerns. Keep the GD number for reissuing lost cards.",
        "helpline": "999",
        "official_url": "https://gd.police.gov.bd",
    },
    {
        "id": "women-child-protection",
        "topic": "Women & Child Violence Prevention",
        "topic_bn": "নারী ও শিশু নির্যাতন প্রতিরোধ",
        "summary": "24/7 confidential support, shelter referral, legal aid, and emergency intervention for women and children facing violence or harassment.",
        "helpline": "109",
        "official_url": "https://mowca.gov.bd",
    },
    {
        "id": "rti-request",
        "topic": "Right to Information (RTI)",
        "topic_bn": "তথ্য অধিকার আইন (RTI)",
        "summary": "Citizens may submit a formal written request to a designated Information Officer to obtain public records within statutory timelines (generally 20 working days; 24 hours if life/liberty is involved).",
        "helpline": "333",
        "official_url": "https://infocom.gov.bd",
    },
    {
        "id": "disability-rights-2013",
        "topic": "Persons with Disabilities Rights & Protection Act 2013",
        "topic_bn": "প্রতিবন্ধী ব্যক্তির অধিকার ও সুরক্ষা আইন ২০১৩",
        "summary": "Protects equal access to public services, education, employment, accessible transport, and legal remedies against discrimination.",
        "helpline": "333",
        "official_url": "https://dss.gov.bd",
    },
]

LEGAL_AID_OFFICES = [
    {
        "district": "Dhaka",
        "office": "District Legal Aid Office, Dhaka Judge Court",
        "provider": "NLASO / Adv. Rashed Karim (Pro-bono panel)",
        "languages": ["Bangla", "English", "BdSL Assisted"],
        "accessible": True,
        "helpline": "16430",
    },
    {
        "district": "Chattogram",
        "office": "District Legal Aid Office, Chattogram Court Building",
        "provider": "NLASO / Adv. Tahmina Akter (Women & Child Protection)",
        "languages": ["Bangla", "English", "Chattogramia"],
        "accessible": True,
        "helpline": "16430",
    },
    {
        "district": "Rajshahi",
        "office": "District Legal Aid Office, Rajshahi Judge Court",
        "provider": "NLASO Panel (Civil, Labor & RTI Appeals)",
        "languages": ["Bangla", "English"],
        "accessible": True,
        "helpline": "16430",
    },
    {
        "district": "Sylhet",
        "office": "District Legal Aid Office, Sylhet Court Complex",
        "provider": "NLASO / Adv. Sumaiya Sultana (Disability Rights)",
        "languages": ["Bangla", "English", "Sylheti"],
        "accessible": True,
        "helpline": "16430",
    },
]

EMERGENCY_CONTACTS = [
    {"number": "999", "service": "National Emergency Service (Police, Fire, Ambulance)", "available": "24/7 Toll-Free"},
    {"number": "333", "service": "National Citizen Information & Service Helpline", "available": "24/7"},
    {"number": "16430", "service": "National Legal Aid Helpline (NLASO)", "available": "24/7 Toll-Free"},
    {"number": "109", "service": "Violence Against Women & Children Prevention Helpline", "available": "24/7 Toll-Free"},
    {"number": "1098", "service": "Child Helpline Bangladesh", "available": "24/7 Toll-Free"},
    {"number": "106", "service": "Anti-Corruption Commission (ACC) Complaint Hotline", "available": "Office Hours / Hotline"},
    {"number": "105", "service": "Election Commission NID Helpline", "available": "Sun–Thu / SMS 24/7"},
    {"number": "16263", "service": "Shastho Batayon (Health Advice)", "available": "24/7"},
]

LEGAL_GLOSSARY = {
    "gd": {
        "term": "GD (General Diary / সাধারণ ডায়েরি)",
        "plain_en": "An official police station log recording a lost item, threat, or incident without immediately filing a criminal trial case.",
        "plain_bn": "হারানো কাগজপত্র, হুমকি বা নিরাপত্তা-সংক্রান্ত ঘটনা থানায় আনুষ্ঠানিকভাবে নথিভুক্ত করার লিখিত বিবরণ।",
    },
    "fir": {
        "term": "FIR (First Information Report / এজাহার)",
        "plain_en": "The formal first written report given to police about a serious (cognizable) crime to start a criminal investigation.",
        "plain_bn": "আমলযোগ্য অপরাধের ক্ষেত্রে থানায় দায়ের করা প্রথম আনুষ্ঠানিক অভিযোগ, যার ভিত্তিতে তদন্ত শুরু হয়।",
    },
    "pro-bono": {
        "term": "Pro-Bono Legal Aid (বিনামূল্যে আইনি সহায়তা)",
        "plain_en": "Free legal advice or court representation provided by NLASO or volunteer lawyers for eligible citizens.",
        "plain_bn": "যোগ্য নাগরিকদের জন্য সরকারি বা স্বেচ্ছাসেবী আইনজীবীর মাধ্যমে বিনামূল্যে আইনি পরামর্শ ও সহায়তা।",
    },
    "rti": {
        "term": "RTI (Right to Information / তথ্য অধিকার)",
        "plain_en": "Your statutory right to ask public offices for non-confidential government records, budgets, and decisions.",
        "plain_bn": "সরকারি অফিস থেকে অ-গোপনীয় তথ্য, বাজেট ও সিদ্ধান্তের কপি চাওয়ার নাগরিক অধিকার।",
    },
    "affidavit": {
        "term": "Affidavit (হলফনামা / এফিডেভিট)",
        "plain_en": "A sworn written statement signed before a notary or magistrate confirming facts such as a name spelling correction.",
        "plain_bn": "নোটারি পাবলিক বা ম্যাজিস্ট্রেটের সামনে স্বাক্ষরিত শপথনামা, যা নাম বা তথ্য সংশোধনে প্রমাণ হিসেবে ব্যবহৃত হয়।",
    },
}

TOOLS = [
    {
        "name": "search_legal_aid_info",
        "description": "Search approved Bangladesh legal-aid guides (NLASO, GD, Women & Child Protection, RTI, Disability Rights).",
        "inputSchema": {
            "type": "object",
            "properties": {"query": {"type": "string"}},
        },
    },
    {
        "name": "get_legal_rights_summary",
        "description": "Return a plain-language summary of citizen rights for a specific civic/legal topic.",
        "inputSchema": {
            "type": "object",
            "properties": {"topic": {"type": "string"}},
            "required": ["topic"],
        },
    },
    {
        "name": "find_legal_aid_offices",
        "description": "Find District Legal Aid offices and accessibility-ready legal counsel by district.",
        "inputSchema": {
            "type": "object",
            "properties": {"district": {"type": "string"}},
        },
    },
    {
        "name": "get_emergency_contacts",
        "description": "Return verified Bangladesh national emergency and legal-aid helpline numbers.",
        "inputSchema": {
            "type": "object",
            "properties": {"category": {"type": "string"}},
        },
    },
    {
        "name": "explain_legal_term",
        "description": "Explain a legal term (GD, FIR, RTI, Pro-Bono, Affidavit) in simple English and Bangla.",
        "inputSchema": {
            "type": "object",
            "properties": {"term": {"type": "string"}},
            "required": ["term"],
        },
    },
]


def handle_tool_call(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "search_legal_aid_info":
        q = str(args.get("query", "")).strip().lower()
        matches = [
            item
            for item in LEGAL_AID_RESOURCES
            if not q or q in item["topic"].lower() or q in item["summary"].lower() or q in item["topic_bn"]
        ]
        return {"content": [{"type": "text", "text": json.dumps({"count": len(matches), "results": matches}, ensure_ascii=False, indent=2)}]}

    if name == "get_legal_rights_summary":
        topic = str(args.get("topic", "")).strip().lower()
        matches = [
            item
            for item in LEGAL_AID_RESOURCES
            if topic in item["id"].lower() or topic in item["topic"].lower() or topic in item["summary"].lower()
        ]
        if not matches:
            return {
                "content": [
                    {
                        "type": "text",
                        "text": json.dumps(
                            {
                                "topic": topic,
                                "notice": "No exact local rights summary found. This tool provides informational guidance only, not legal representation.",
                                "helpline": "16430 (NLASO Toll-Free Legal Aid)",
                                "official_url": "https://nlaso.gov.bd",
                            },
                            ensure_ascii=False,
                            indent=2,
                        ),
                    }
                ]
            }
        return {
            "content": [
                {
                    "type": "text",
                    "text": json.dumps(
                        {
                            "disclaimer": "Informational summary only; consult a licensed advocate or NLASO (16430) for legal advice.",
                            "rights": matches,
                        },
                        ensure_ascii=False,
                        indent=2,
                    ),
                }
            ]
        }

    if name == "find_legal_aid_offices":
        dist = str(args.get("district", "")).strip().lower()
        offices = [o for o in LEGAL_AID_OFFICES if not dist or dist in o["district"].lower()]
        return {
            "content": [
                {
                    "type": "text",
                    "text": json.dumps(
                        {
                            "district_query": dist or "all",
                            "count": len(offices),
                            "offices": offices,
                            "nationwide_helpline": "16430",
                        },
                        ensure_ascii=False,
                        indent=2,
                    ),
                }
            ]
        }

    if name == "get_emergency_contacts":
        cat = str(args.get("category", "")).strip().lower()
        contacts = [c for c in EMERGENCY_CONTACTS if not cat or cat in c["service"].lower() or cat in c["number"]]
        return {"content": [{"type": "text", "text": json.dumps({"contacts": contacts}, ensure_ascii=False, indent=2)}]}

    if name == "explain_legal_term":
        key = str(args.get("term", "")).strip().lower()
        entry = LEGAL_GLOSSARY.get(key)
        if not entry:
            for k, val in LEGAL_GLOSSARY.items():
                if key in k or key in val["term"].lower():
                    entry = val
                    break
        if not entry:
            return {
                "content": [
                    {
                        "type": "text",
                        "text": json.dumps(
                            {
                                "error": f"Term '{key}' not found in local glossary.",
                                "available_terms": sorted(LEGAL_GLOSSARY.keys()),
                                "helpline": "16430",
                            },
                            ensure_ascii=False,
                            indent=2,
                        ),
                    }
                ],
                "isError": True,
            }
        return {"content": [{"type": "text", "text": json.dumps(entry, ensure_ascii=False, indent=2)}]}

    return {"content": [{"type": "text", "text": f"Unknown tool: {name}"}], "isError": True}


def process_rpc(req: dict[str, Any]) -> dict[str, Any] | None:
    method = req.get("method")
    req_id = req.get("id")
    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
                "capabilities": {"tools": {}},
            },
        }
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        params = req.get("params") or {}
        result = handle_tool_call(str(params.get("name", "")), dict(params.get("arguments") or {}))
        return {"jsonrpc": "2.0", "id": req_id, "result": result}
    return None


def run_stdio() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            resp = process_rpc(req)
            if resp is not None:
                sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
                sys.stdout.flush()
        except Exception as exc:
            sys.stderr.write(f"MCP parse error: {exc}\n")
            sys.stderr.flush()


class McpHttpHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path in ("/", "/mcp"):
            body = json.dumps(
                {
                    "server": SERVER_NAME,
                    "version": SERVER_VERSION,
                    "transport": "Streamable HTTP",
                    "toolCount": len(TOOLS),
                    "tools": [t["name"] for t in TOOLS],
                },
                ensure_ascii=False,
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8")
        try:
            req = json.loads(raw)
            resp = process_rpc(req) or {"jsonrpc": "2.0", "id": req.get("id"), "error": {"code": -32601, "message": "Method not found"}}
            body = json.dumps(resp, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as exc:
            err = json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": str(exc)}}).encode("utf-8")
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(err)))
            self.end_headers()
            self.wfile.write(err)

    def log_message(self, format: str, *args: Any) -> None:
        return


def main() -> None:
    parser = argparse.ArgumentParser(description="Nagorik Legal Aid MCP Server")
    parser.add_argument("--http", action="store_true", help="Serve Streamable HTTP JSON-RPC instead of stdio")
    parser.add_argument("--port", type=int, default=3002, help="HTTP port when using --http")
    args = parser.parse_args()
    if args.http:
        server = HTTPServer(("127.0.0.1", args.port), McpHttpHandler)
        print(f"{SERVER_NAME} listening on http://127.0.0.1:{args.port}/mcp", flush=True)
        server.serve_forever()
    else:
        run_stdio()


if __name__ == "__main__":
    main()
