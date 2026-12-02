import os

from synchub import ponte


def test_apaga_chave_da_ia_que_saiu(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    pasta = tmp_path / "N1Toolbox"
    pasta.mkdir()
    (pasta / "ia-chave.bin").write_bytes(b"x")
    (pasta / "ia.json").write_text("{}")
    (pasta / "jira-token.bin").write_bytes(b"t")
    ponte.apagar_restos_da_ia()
    assert sorted(os.listdir(pasta)) == ["jira-token.bin"]
