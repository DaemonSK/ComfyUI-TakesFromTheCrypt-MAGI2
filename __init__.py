"""Takes from the Crypt — MAGI-2 Edition."""

WEB_DIRECTORY = "./web"


async def comfy_entrypoint():
    from .src.nodes import CryptExtension
    return CryptExtension()


__all__ = ["WEB_DIRECTORY", "comfy_entrypoint"]
