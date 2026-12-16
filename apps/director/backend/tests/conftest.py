"""Test setup for the Director backend.

The gate and session tests need Flask and the director package, not the provider SDKs (OpenAI, VideoDB, ElevenLabs,
...), which are large. When one of those is not installed, a stand-in module is registered so ``director.handler`` and the
agents import; no test calls a provider. With the full requirements installed, the real packages are used.
"""
import importlib.abc
import importlib.machinery
import importlib.util
import sys
import types

PROVIDER_PACKAGES = (
    "openai", "openai_function_calling", "anthropic", "videodb", "elevenlabs", "yt_dlp", "slack_sdk", "replicate",
    "PIL", "composio", "composio_openai", "google", "fal_client", "psycopg2",
)


class _AnyMeta(type):
    def __getattr__(cls, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _Anything()


class _Anything(metaclass=_AnyMeta):
    """A class that takes any arguments and has any attribute, so module-level uses of an SDK do not fail."""

    def __init__(self, *args, **kwargs):
        pass

    def __call__(self, *args, **kwargs):
        return _Anything()

    def __getattr__(self, name):
        return _Anything()

    def __iter__(self):
        return iter(())


class _StubModule(types.ModuleType):
    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        stub = type(name, (_Anything,), {})
        setattr(self, name, stub)
        return stub


class _StubFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def __init__(self, roots):
        self.roots = roots

    def find_spec(self, fullname, path, target=None):
        if fullname.split(".")[0] in self.roots:
            return importlib.machinery.ModuleSpec(fullname, self, is_package=True)
        return None

    def create_module(self, spec):
        module = _StubModule(spec.name)
        module.__path__ = []
        return module

    def exec_module(self, module):
        pass


_missing = {name for name in PROVIDER_PACKAGES if importlib.util.find_spec(name) is None}
if _missing:
    sys.meta_path.append(_StubFinder(_missing))
