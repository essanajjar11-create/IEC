from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from lxml import etree

from app.core.networks.base import NetworkData
from app.core.siprotec5.ied_models import SiprotecIED, build_ieds_for_network

SCL_NS = "http://www.iec.ch/61850/2003/SCL"
NSMAP = {None: SCL_NS}
OUTPUT_DIR = Path(__file__).resolve().parents[3] / "generated_scl"


def _add_data_type_templates(root: etree._Element) -> None:
    dtt = etree.SubElement(root, "DataTypeTemplates")
    ln_types = [
        ("LLN0_SIP5", "LLN0", [("Mod", "ENC"), ("Beh", "ENS"), ("Health", "ENS")]),
        ("LPHD_SIP5", "LPHD", [("PhyHealth", "ENS")]),
        ("MMXU_SIP5", "MMXU", [("A", "WYE"), ("PhV", "WYE"), ("TotW", "MV"), ("Hz", "MV")]),
        ("XCBR_SIP5", "XCBR", [("Pos", "DPC"), ("BlkOpn", "SPC"), ("BlkCls", "SPC")]),
        ("CSWI_SIP5", "CSWI", [("Pos", "DPC")]),
        ("CILO_SIP5", "CILO", [("EnaOpn", "SPS"), ("EnaCls", "SPS")]),
        ("RSYN_SIP5", "RSYN", [("Rel", "SPS")]),
        ("PTOC_SIP5", "PTOC", [("Str", "ACD"), ("Op", "ACT")]),
        ("PIOC_SIP5", "PIOC", [("Str", "ACD"), ("Op", "ACT")]),
        ("PDIS_SIP5", "PDIS", [("Str", "ACD"), ("Op", "ACT")]),
        ("PDIF_SIP5", "PDIF", [("Str", "ACD"), ("Op", "ACT")]),
        ("RREC_SIP5", "RREC", [("Op", "ACT"), ("AutoRecSt", "ENS")]),
        ("RBRF_SIP5", "RBRF", [("OpEx", "ACT"), ("OpIn", "ACT")]),
        ("PTRC_SIP5", "PTRC", [("Tr", "ACT")]),
    ]
    for tid, ln_class, dos in ln_types:
        lt = etree.SubElement(dtt, "LNodeType", id=tid, lnClass=ln_class)
        for do_name, do_type in dos:
            etree.SubElement(lt, "DO", name=do_name, type=do_type)

    for do_type, cdc in [("ENC", "ENC"), ("ENS", "ENS"), ("WYE", "WYE"), ("MV", "MV"), ("DPC", "DPC"), ("SPC", "SPC"), ("SPS", "SPS"), ("ACD", "ACD"), ("ACT", "ACT")]:
        dt = etree.SubElement(dtt, "DOType", id=do_type, cdc=cdc)
        if cdc in ("ACT", "ACD"):
            etree.SubElement(dt, "DA", name="general", fc="ST", bType="BOOLEAN")
        elif cdc == "SPS":
            etree.SubElement(dt, "DA", name="stVal", fc="ST", bType="BOOLEAN")
        elif cdc == "DPC":
            etree.SubElement(dt, "DA", name="stVal", fc="ST", bType="Dbpos")
        else:
            etree.SubElement(dt, "DA", name="mag", fc="MX", bType="Struct", type="AnalogueValue")


def _ied_connected_buses(network: NetworkData, ied: SiprotecIED) -> set[int]:
    buses: set[int] = set()
    cb = network.breakers.get(ied.breaker_id)
    if cb:
        if cb.bus_id is not None:
            buses.add(cb.bus_id)
        if cb.branch_id and cb.branch_id in network.branches:
            br = network.branches[cb.branch_id]
            buses.add(br.from_bus)
            buses.add(br.to_bus)
    return buses


def _compute_goose_subscriptions(
    network: NetworkData,
    ied: SiprotecIED,
    all_ieds: list[SiprotecIED],
) -> list[dict[str, str]]:
    """Derive topology-authentic peer GOOSE <ExtRef> subscriptions (50BF, POTT/87L, FLISR)."""
    subs: list[dict[str, str]] = []
    seen: set[tuple[str, str, str, str]] = set()

    def _add(peer: SiprotecIED, ld_inst: str, ln_class: str, do_name: str, da_name: str, int_addr: str, desc: str) -> None:
        key = (peer.ied_id, ld_inst, ln_class, do_name)
        if key in seen or peer.ied_id == ied.ied_id:
            return
        seen.add(key)
        subs.append({
            "iedName": peer.ied_id,
            "ldInst": ld_inst,
            "lnClass": ln_class,
            "lnInst": "1",
            "doName": do_name,
            "daName": da_name,
            "intAddr": int_addr,
            "serviceType": "GOOSE",
            "srcLDInst": "CTRL",
            "srcLNClass": "LLN0",
            "srcCBName": f"gcb_{peer.ied_id}",
            "desc": desc,
        })

    my_buses = _ied_connected_buses(network, ied)
    my_cb = network.breakers.get(ied.breaker_id)
    my_local_bus = my_cb.bus_id if my_cb else None

    # 1. ANSI 50BF Breaker Failure busbar back-trip subscriptions among peers sharing a busbar
    for peer in all_ieds:
        if peer.ied_id == ied.ied_id:
            continue
        peer_buses = _ied_connected_buses(network, peer)
        shared = my_buses & peer_buses
        if shared and "RBRF1" in peer.logical_nodes:
            bus_label = ",".join(f"B{b}" for b in sorted(shared))
            _add(
                peer, "PROT", "RBRF", "OpEx", "general",
                f"CFC_50BF_Rx_{peer.ied_id}",
                f"50BF Breaker Failure GOOSE back-trip from {peer.ied_id} on {bus_label}",
            )

    # 2. 220 kV HV line POTT / 87L teleprotection subscriptions (IEEE 9-Bus)
    if network.network_id == "ieee9_iec" and ied.model in ("7SA87", "7SL87") and ied.protected_element_id in network.branches:
        br = network.branches[ied.protected_element_id]
        remote_bus = br.to_bus if my_local_bus == br.from_bus else br.from_bus
        scheme = "87L" if ied.model == "7SL87" else "POTT"
        for peer in all_ieds:
            if peer.ied_id == ied.ied_id or peer.model not in ("7SA87", "7SL87"):
                continue
            if remote_bus in _ied_connected_buses(network, peer):
                _add(
                    peer, "PROT", "PTRC", "Tr", "general",
                    f"CFC_{scheme}_Rx_{peer.ied_id}",
                    f"{scheme} remote-bus teleprotection permissive trip from {peer.ied_id} (Bus {remote_bus})",
                )

    # 3. IEEE 33-Bus FLISR self-healing GOOSE subscriptions
    if network.network_id == "ieee33_iec":
        if ied.ied_id == "IED_FLISR_TIE":
            for peer in all_ieds:
                if peer.ied_id != ied.ied_id:
                    _add(
                        peer, "PROT", "PTRC", "Tr", "general",
                        f"CFC_FLISR_Trip_{peer.ied_id}",
                        f"FLISR fault isolation trigger from {peer.ied_id}",
                    )
                    _add(
                        peer, "CTRL", "XCBR", "Pos", "stVal",
                        f"CFC_FLISR_Pos_{peer.ied_id}",
                        f"FLISR breaker position supervision from {peer.ied_id}",
                    )
        else:
            flisr_peer = next((p for p in all_ieds if p.ied_id == "IED_FLISR_TIE"), None)
            if flisr_peer:
                _add(
                    flisr_peer, "CTRL", "XCBR", "Pos", "stVal",
                    "CFC_FLISR_TieStatus_Rx",
                    "FLISR tie-switch closure status interlock from IED_FLISR_TIE",
                )

    return subs


def _add_ied_element(
    parent: etree._Element,
    ied_id: str,
    model: str,
    lns: list[str],
    app_id: str,
    ext_refs: list[dict[str, str]] | None = None,
    settings: dict | None = None,
) -> None:
    ied_el = etree.SubElement(
        parent, "IED",
        name=ied_id,
        type=model,
        manufacturer="Siemens",
        configVersion="SIPROTEC5-V9.80",
        desc=f"Siemens SIPROTEC 5 {model} Protection & Automation IED",
    )
    if settings:
        priv = etree.SubElement(ied_el, "Private", type="SIEMENS-SIPROTEC5-SETTINGS")
        for k, v in sorted(settings.items()):
            etree.SubElement(priv, "Setting", name=str(k), value=str(v))

    ap = etree.SubElement(ied_el, "AccessPoint", name="AP1")
    srv = etree.SubElement(ap, "Server")
    etree.SubElement(srv, "Authentication")

    # Logical Devices: CTRL, MEAS, PROT
    ld_ctrl = etree.SubElement(srv, "LDevice", inst="CTRL")
    ln0_c = etree.SubElement(ld_ctrl, "LN0", lnClass="LLN0", inst="", lnType="LLN0_SIP5")
    ds_g = etree.SubElement(ln0_c, "DataSet", name="DS_GOOSE_TRIP")
    etree.SubElement(ds_g, "FCDA", ldInst="PROT", lnClass="PTRC", lnInst="1", doName="Tr", daName="general", fc="ST")
    if "RBRF1" in lns:
        etree.SubElement(ds_g, "FCDA", ldInst="PROT", lnClass="RBRF", lnInst="1", doName="OpEx", daName="general", fc="ST")
    etree.SubElement(ds_g, "FCDA", ldInst="CTRL", lnClass="XCBR", lnInst="1", doName="Pos", daName="stVal", fc="ST")
    etree.SubElement(ln0_c, "ReportControl", name=f"rcb_{ied_id}", datSet="DS_GOOSE_TRIP", confRev="1", rptID=f"{ied_id}_MMS")
    etree.SubElement(
        ln0_c, "GSEControl",
        name=f"gcb_{ied_id}",
        appID=app_id,
        datSet="DS_GOOSE_TRIP",
        confRev="1",
        type="GOOSE",
    )
    if ext_refs:
        inputs_el = etree.SubElement(ln0_c, "Inputs")
        for ref in ext_refs:
            etree.SubElement(inputs_el, "ExtRef", **ref)

    etree.SubElement(ld_ctrl, "LN", lnClass="LPHD", inst="1", lnType="LPHD_SIP5")
    for ln in ("XCBR", "CSWI", "CILO"):
        if f"{ln}1" in lns:
            etree.SubElement(ld_ctrl, "LN", lnClass=ln, inst="1", lnType=f"{ln}_SIP5")
    etree.SubElement(ld_ctrl, "LN", lnClass="RSYN", inst="1", lnType="RSYN_SIP5")

    ld_meas = etree.SubElement(srv, "LDevice", inst="MEAS")
    etree.SubElement(ld_meas, "LN0", lnClass="LLN0", inst="", lnType="LLN0_SIP5")
    etree.SubElement(ld_meas, "LN", lnClass="MMXU", inst="1", lnType="MMXU_SIP5")

    ld_prot = etree.SubElement(srv, "LDevice", inst="PROT")
    etree.SubElement(ld_prot, "LN0", lnClass="LLN0", inst="", lnType="LLN0_SIP5")
    for ln in ("PTRC", "PTOC", "PIOC", "PDIS", "PDIF", "RREC", "RBRF"):
        if f"{ln}1" in lns:
            etree.SubElement(ld_prot, "LN", lnClass=ln, inst="1", lnType=f"{ln}_SIP5")


def _add_connected_ap(sn: etree._Element, network: NetworkData, ied: SiprotecIED, vlan_idx: int) -> None:
    cap = etree.SubElement(sn, "ConnectedAP", iedName=ied.ied_id, apName="AP1")
    addr = etree.SubElement(cap, "Address")
    etree.SubElement(addr, "P", type="IP").text = ied.ip_address
    etree.SubElement(addr, "P", type="IP-SUBNET").text = "255.255.255.0"
    etree.SubElement(addr, "P", type="IP-GATEWAY").text = "10.16.1.1" if network.network_id == "ieee9_iec" else "10.33.1.1"
    gse = etree.SubElement(cap, "GSE", ldInst="CTRL", cbName=f"gcb_{ied.ied_id}")
    gaddr = etree.SubElement(gse, "Address")
    etree.SubElement(gaddr, "P", type="MAC-Address").text = ied.goose_mac
    etree.SubElement(gaddr, "P", type="APPID").text = ied.goose_appid.replace("0x", "").upper().zfill(4)
    etree.SubElement(gaddr, "P", type="VLAN-ID").text = f"{100 + vlan_idx:03d}"
    etree.SubElement(gaddr, "P", type="VLAN-PRIORITY").text = "4"
    etree.SubElement(gse, "MinTime", unit="s", multiplier="m").text = "2"
    etree.SubElement(gse, "MaxTime", unit="s", multiplier="m").text = "1000"


def generate_scd_xml(network: NetworkData, ieds: list[SiprotecIED]) -> str:
    """Generate valid IEC 61850-6 Edition 2.1 SCD XML with peer GOOSE <Inputs><ExtRef> bindings."""
    root = etree.Element(
        "SCL",
        nsmap=NSMAP,
        version="2007",
        revision="B",
        release="4",
    )
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    header = etree.SubElement(root, "Header", id=f"{network.network_id.upper()}_SCD", version="1.0", revision="2", toolID="IEC-SIPROTEC5-SCADA")
    hist = etree.SubElement(header, "History")
    etree.SubElement(hist, "Hitem", version="1.0", revision="2", when=now, who="Automation Engineer", what="Generated IEC 61850-6 Edition 2.1 SCD with GOOSE ExtRef subscriptions")

    # Substation topology
    sub = etree.SubElement(root, "Substation", name=f"SUB_{network.network_id.upper()}", desc=network.name)
    v_levels = sorted({b.v_base_kv for b in network.buses.values()}, reverse=True)
    for kv in v_levels:
        vl = etree.SubElement(sub, "VoltageLevel", name=f"VL_{int(kv)}kV", nomFreq=str(int(network.frequency_hz)))
        etree.SubElement(vl, "Voltage", multiplier="k", unit="V").text = f"{kv:g}"
        for ied in ieds:
            cb = network.breakers.get(ied.breaker_id)
            if cb and abs(cb.rated_kv - kv) < 1.0:
                bay = etree.SubElement(vl, "Bay", name=ied.ied_id, desc=ied.bay_name)
                ce = etree.SubElement(bay, "ConductingEquipment", name=cb.breaker_id, type="CBR", desc=cb.name)
                etree.SubElement(ce, "LNode", lnInst="1", lnClass="XCBR", iedName=ied.ied_id, ldInst="CTRL")

    # Communication section
    comm = etree.SubElement(root, "Communication")
    sn = etree.SubElement(comm, "SubNetwork", name="IEC61850_StationBus", type="8-MMS")
    for idx, ied in enumerate(ieds, start=1):
        _add_connected_ap(sn, network, ied, idx)

    for ied in ieds:
        ext_refs = _compute_goose_subscriptions(network, ied, ieds)
        _add_ied_element(
            root,
            ied.ied_id,
            ied.model,
            ied.logical_nodes,
            ied.goose_appid.replace("0x", "").upper(),
            ext_refs=ext_refs,
        )

    _add_data_type_templates(root)
    return etree.tostring(root, pretty_print=True, xml_declaration=True, encoding="UTF-8").decode("utf-8")


def generate_cid_xml(
    network: NetworkData,
    ied: SiprotecIED,
    all_ieds: list[SiprotecIED] | None = None,
) -> str:
    """Generate a valid IEC 61850-6 Edition 2.1 Configured IED Description (.cid) XML for one IED."""
    peer_ieds = all_ieds if all_ieds is not None else build_ieds_for_network(network)
    root = etree.Element(
        "SCL",
        nsmap=NSMAP,
        version="2007",
        revision="B",
        release="4",
    )
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    header = etree.SubElement(root, "Header", id=f"{ied.ied_id}_CID", version="1.0", revision="1", toolID="IEC-SIPROTEC5-DIGSI5")
    hist = etree.SubElement(header, "History")
    etree.SubElement(hist, "Hitem", version="1.0", revision="1", when=now, who="Protection Engineer", what=f"Generated CID for {ied.ied_id} ({ied.model})")

    # Substation Bay assignment for this single IED
    sub = etree.SubElement(root, "Substation", name=f"SUB_{network.network_id.upper()}", desc=network.name)
    cb = network.breakers.get(ied.breaker_id)
    kv = cb.rated_kv if cb else next(iter(network.buses.values())).v_base_kv
    vl = etree.SubElement(sub, "VoltageLevel", name=f"VL_{int(kv)}kV", nomFreq=str(int(network.frequency_hz)))
    etree.SubElement(vl, "Voltage", multiplier="k", unit="V").text = f"{kv:g}"
    bay = etree.SubElement(vl, "Bay", name=ied.ied_id, desc=ied.bay_name)
    if cb:
        ce = etree.SubElement(bay, "ConductingEquipment", name=cb.breaker_id, type="CBR", desc=cb.name)
        etree.SubElement(ce, "LNode", lnInst="1", lnClass="XCBR", iedName=ied.ied_id, ldInst="CTRL")

    # Communication section for this IED
    comm = etree.SubElement(root, "Communication")
    sn = etree.SubElement(comm, "SubNetwork", name="IEC61850_StationBus", type="8-MMS")
    vlan_idx = next((idx for idx, p in enumerate(peer_ieds, start=1) if p.ied_id == ied.ied_id), 1)
    _add_connected_ap(sn, network, ied, vlan_idx)

    # Configured IED element with GOOSE ExtRef subscriptions and active protection settings
    ext_refs = _compute_goose_subscriptions(network, ied, peer_ieds)
    _add_ied_element(
        root,
        ied.ied_id,
        ied.model,
        ied.logical_nodes,
        ied.goose_appid.replace("0x", "").upper(),
        ext_refs=ext_refs,
        settings=ied.settings,
    )

    _add_data_type_templates(root)
    return etree.tostring(root, pretty_print=True, xml_declaration=True, encoding="UTF-8").decode("utf-8")


ICD_MODELS: dict[str, list[str]] = {
    "7SA87": ["LLN0", "LPHD1", "MMXU1", "XCBR1", "CSWI1", "CILO1", "PTRC1", "PDIS1", "PTOC1", "PIOC1", "RREC1", "RBRF1"],
    "7SL87": ["LLN0", "LPHD1", "MMXU1", "XCBR1", "CSWI1", "CILO1", "PTRC1", "PDIF1", "PDIS1", "PTOC1", "RREC1", "RBRF1"],
    "7UT85": ["LLN0", "LPHD1", "MMXU1", "XCBR1", "CSWI1", "CILO1", "PTRC1", "PDIF1", "PTOC1", "RBRF1"],
    "7SJ85": ["LLN0", "LPHD1", "MMXU1", "XCBR1", "CSWI1", "CILO1", "PTRC1", "PTOC1", "PIOC1", "RREC1", "RBRF1"],
}


def generate_icd_xml(model_name: str) -> str:
    """Generate a valid IEC 61850-6 Edition 2.1 ICD template file for a SIPROTEC 5 model."""
    model = model_name.upper()
    if model not in ICD_MODELS:
        raise ValueError(f"Unknown SIPROTEC 5 model: {model_name}")
    root = etree.Element("SCL", nsmap=NSMAP, version="2007", revision="B", release="4")
    etree.SubElement(root, "Header", id=f"TEMPLATE_{model}", version="1.0", revision="1", toolID="DIGSI5-COMPAT-GEN")
    _add_ied_element(root, f"TEMPLATE_{model}", model, ICD_MODELS[model], "0001")
    _add_data_type_templates(root)
    return etree.tostring(root, pretty_print=True, xml_declaration=True, encoding="UTF-8").decode("utf-8")


def save_scl_files(network: NetworkData, ieds: list[SiprotecIED]) -> dict[str, str]:
    """Persist SCD file for active network and all 4 SIPROTEC 5 ICD templates."""
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    saved: dict[str, str] = {}
    scd_name = "substation_ieee9.scd" if network.network_id == "ieee9_iec" else "substation_ieee33.scd"
    scd_path = OUTPUT_DIR / scd_name
    scd_path.write_text(generate_scd_xml(network, ieds), encoding="utf-8")
    saved[scd_name] = str(scd_path)

    for model in ICD_MODELS:
        icd_path = OUTPUT_DIR / f"{model}.icd"
        icd_path.write_text(generate_icd_xml(model), encoding="utf-8")
        saved[f"{model}.icd"] = str(icd_path)
    return saved
