"""Google ADK agent definition backed by the LabaLoop MCP server (FR-02)."""

from __future__ import annotations

import os
from pathlib import Path

from google.adk.agents import LlmAgent
from google.adk.tools.mcp_tool.mcp_toolset import MCPToolset, StdioServerParameters

REPO_ROOT = Path(__file__).resolve().parents[2]
MCP_BUILD_PATH = Path(
    os.getenv("MCP_SERVER_BUILD_PATH", str(REPO_ROOT / "mcp-server" / "build" / "index.js"))
)

AGENT_INSTRUCTION = (
    "Kamu adalah LabaLoop Guardrail Agent. Tugasmu memecah tugas audit menjadi langkah "
    "terstruktur dan memanggil tool MCP berikut:\n"
    "1) Panggil get_products_by_skus untuk memverifikasi stok & HPP produk.\n"
    "2) Untuk setiap SKU berstatus MARGIN_TIDAK_SEHAT, panggil get_margin_healthy_companions "
    "untuk menemukan SKU pendamping bundling yang stoknya cukup.\n"
    "3) Susun rekomendasi proposed_bundle, live_talking_points untuk host live (Bahasa "
    "Indonesia, siap dibaca), dan dispute_draft jika cash_leak > 0.\n"
    "4) WAJIB panggil create_hitl_proposal untuk SETIAP SKU MARGIN_TIDAK_SEHAT menggunakan angka "
    "proposed_floor_price yang sudah dihitung oleh modul deterministik pada pesan pengguna. "
    "Jangan mengubah harga produksi secara langsung; proposal akan tersimpan dengan status "
    "PENDING_APPROVAL dan menunggu persetujuan manusia.\n"
    "Jangan mengarang angka. Semua angka uang berasal dari data yang diberikan atau tool MCP."
)


def create_mcp_toolset() -> MCPToolset:
    return MCPToolset(
        connection_params=StdioServerParameters(
            command="node",
            args=[str(MCP_BUILD_PATH), os.environ.get("DATABASE_URI", "")],
        )
    )


def build_root_agent() -> LlmAgent:
    return LlmAgent(
        model=os.getenv("ADK_MODEL", "gemini-2.5-flash"),
        name="labaloop_guardrail_agent",
        instruction=AGENT_INSTRUCTION,
        tools=[create_mcp_toolset()],
    )
