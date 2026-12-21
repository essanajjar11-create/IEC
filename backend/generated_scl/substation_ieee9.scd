<?xml version='1.0' encoding='UTF-8'?>
<SCL xmlns="http://www.iec.ch/61850/2003/SCL" version="2007" revision="B" release="4">
  <Header id="IEEE9_IEC_SCD" version="1.0" revision="2" toolID="IEC-SIPROTEC5-SCADA">
    <History>
      <Hitem version="1.0" revision="2" when="2026-12-21T20:20:46Z" who="Automation Engineer" what="Generated IEC 61850-6 Edition 2.1 SCD with GOOSE ExtRef subscriptions"/>
    </History>
  </Header>
  <Substation name="SUB_IEEE9_IEC" desc="IEEE 9-Bus (IEC 220 kV / 50 Hz)">
    <VoltageLevel name="VL_220kV" nomFreq="50">
      <Voltage multiplier="k" unit="V">220</Voltage>
      <Bay name="IED_T1" desc="Bay T1 (15.75/220 kV)">
        <ConductingEquipment name="CB_T1" type="CBR" desc="Q1 TX-1 HV">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_T1" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_T2" desc="Bay T2 (18/220 kV)">
        <ConductingEquipment name="CB_T2" type="CBR" desc="Q2 TX-2 HV">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_T2" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_T3" desc="Bay T3 (11/220 kV)">
        <ConductingEquipment name="CB_T3" type="CBR" desc="Q3 TX-3 HV">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_T3" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_L45" desc="Bay L4-5 (220 kV)">
        <ConductingEquipment name="CB_L45" type="CBR" desc="Q45 OHL 4-5">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_L45" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_L46" desc="Bay L4-6 (220 kV)">
        <ConductingEquipment name="CB_L46" type="CBR" desc="Q46 OHL 4-6">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_L46" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_L57" desc="Bay L5-7 (220 kV)">
        <ConductingEquipment name="CB_L57" type="CBR" desc="Q57 OHL 5-7">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_L57" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_L69" desc="Bay L6-9 (220 kV)">
        <ConductingEquipment name="CB_L69" type="CBR" desc="Q69 OHL 6-9">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_L69" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_L78" desc="Bay L7-8 (220 kV)">
        <ConductingEquipment name="CB_L78" type="CBR" desc="Q78 OHL 7-8">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_L78" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_L89" desc="Bay L8-9 (220 kV)">
        <ConductingEquipment name="CB_L89" type="CBR" desc="Q89 OHL 8-9">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_L89" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_F5" desc="SS-5 Feeder A">
        <ConductingEquipment name="CB_F5" type="CBR" desc="Q5 Feeder A">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_F5" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_F6" desc="SS-6 Feeder B">
        <ConductingEquipment name="CB_F6" type="CBR" desc="Q6 Feeder B">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_F6" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_F8" desc="SS-8 Feeder C">
        <ConductingEquipment name="CB_F8" type="CBR" desc="Q8 Feeder C">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_F8" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
    </VoltageLevel>
    <VoltageLevel name="VL_18kV" nomFreq="50">
      <Voltage multiplier="k" unit="V">18</Voltage>
    </VoltageLevel>
    <VoltageLevel name="VL_15kV" nomFreq="50">
      <Voltage multiplier="k" unit="V">15.75</Voltage>
    </VoltageLevel>
    <VoltageLevel name="VL_11kV" nomFreq="50">
      <Voltage multiplier="k" unit="V">11</Voltage>
    </VoltageLevel>
  </Substation>
  <Communication>
    <SubNetwork name="IEC61850_StationBus" type="8-MMS">
      <ConnectedAP iedName="IED_T1" apName="AP1">
        <Address>
          <P type="IP">10.16.1.11</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_T1">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:11</P>
            <P type="APPID">0011</P>
            <P type="VLAN-ID">101</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_T2" apName="AP1">
        <Address>
          <P type="IP">10.16.1.12</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_T2">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:12</P>
            <P type="APPID">0012</P>
            <P type="VLAN-ID">102</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_T3" apName="AP1">
        <Address>
          <P type="IP">10.16.1.13</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_T3">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:13</P>
            <P type="APPID">0013</P>
            <P type="VLAN-ID">103</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_L45" apName="AP1">
        <Address>
          <P type="IP">10.16.1.21</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_L45">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:21</P>
            <P type="APPID">0021</P>
            <P type="VLAN-ID">104</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_L46" apName="AP1">
        <Address>
          <P type="IP">10.16.1.22</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_L46">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:22</P>
            <P type="APPID">0022</P>
            <P type="VLAN-ID">105</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_L57" apName="AP1">
        <Address>
          <P type="IP">10.16.1.23</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_L57">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:23</P>
            <P type="APPID">0023</P>
            <P type="VLAN-ID">106</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_L69" apName="AP1">
        <Address>
          <P type="IP">10.16.1.24</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_L69">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:24</P>
            <P type="APPID">0024</P>
            <P type="VLAN-ID">107</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_L78" apName="AP1">
        <Address>
          <P type="IP">10.16.1.25</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_L78">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:25</P>
            <P type="APPID">0025</P>
            <P type="VLAN-ID">108</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_L89" apName="AP1">
        <Address>
          <P type="IP">10.16.1.26</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_L89">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:26</P>
            <P type="APPID">0026</P>
            <P type="VLAN-ID">109</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_F5" apName="AP1">
        <Address>
          <P type="IP">10.16.1.31</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_F5">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:31</P>
            <P type="APPID">0031</P>
            <P type="VLAN-ID">110</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_F6" apName="AP1">
        <Address>
          <P type="IP">10.16.1.32</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_F6">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:32</P>
            <P type="APPID">0032</P>
            <P type="VLAN-ID">111</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_F8" apName="AP1">
        <Address>
          <P type="IP">10.16.1.33</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.16.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_F8">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:00:33</P>
            <P type="APPID">0033</P>
            <P type="VLAN-ID">112</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
    </SubNetwork>
  </Communication>
  <IED name="IED_T1" type="7UT85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7UT85 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_T1" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_T1_MMS"/>
            <GSEControl name="gcb_IED_T1" appID="0011" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_L45" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L45" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L45" desc="50BF Breaker Failure GOOSE back-trip from IED_L45 on B4"/>
              <ExtRef iedName="IED_L46" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L46" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L46" desc="50BF Breaker Failure GOOSE back-trip from IED_L46 on B4"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PDIF" inst="1" lnType="PDIF_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_T2" type="7UT85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7UT85 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_T2" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_T2_MMS"/>
            <GSEControl name="gcb_IED_T2" appID="0012" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_L57" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L57" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L57" desc="50BF Breaker Failure GOOSE back-trip from IED_L57 on B7"/>
              <ExtRef iedName="IED_L78" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L78" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L78" desc="50BF Breaker Failure GOOSE back-trip from IED_L78 on B7"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PDIF" inst="1" lnType="PDIF_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_T3" type="7UT85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7UT85 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_T3" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_T3_MMS"/>
            <GSEControl name="gcb_IED_T3" appID="0013" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_L69" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L69" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L69" desc="50BF Breaker Failure GOOSE back-trip from IED_L69 on B9"/>
              <ExtRef iedName="IED_L89" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L89" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L89" desc="50BF Breaker Failure GOOSE back-trip from IED_L89 on B9"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PDIF" inst="1" lnType="PDIF_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_L45" type="7SA87" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SA87 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_L45" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_L45_MMS"/>
            <GSEControl name="gcb_IED_L45" appID="0021" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_T1" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_T1" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_T1" desc="50BF Breaker Failure GOOSE back-trip from IED_T1 on B4"/>
              <ExtRef iedName="IED_L46" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L46" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L46" desc="50BF Breaker Failure GOOSE back-trip from IED_L46 on B4"/>
              <ExtRef iedName="IED_L57" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L57" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L57" desc="50BF Breaker Failure GOOSE back-trip from IED_L57 on B5"/>
              <ExtRef iedName="IED_F5" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_F5" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_F5" desc="50BF Breaker Failure GOOSE back-trip from IED_F5 on B5"/>
              <ExtRef iedName="IED_L57" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_POTT_Rx_IED_L57" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L57" desc="POTT remote-bus teleprotection permissive trip from IED_L57 (Bus 5)"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="PDIS" inst="1" lnType="PDIS_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_L46" type="7SA87" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SA87 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_L46" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_L46_MMS"/>
            <GSEControl name="gcb_IED_L46" appID="0022" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_T1" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_T1" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_T1" desc="50BF Breaker Failure GOOSE back-trip from IED_T1 on B4"/>
              <ExtRef iedName="IED_L45" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L45" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L45" desc="50BF Breaker Failure GOOSE back-trip from IED_L45 on B4"/>
              <ExtRef iedName="IED_L69" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L69" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L69" desc="50BF Breaker Failure GOOSE back-trip from IED_L69 on B6"/>
              <ExtRef iedName="IED_F6" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_F6" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_F6" desc="50BF Breaker Failure GOOSE back-trip from IED_F6 on B6"/>
              <ExtRef iedName="IED_L69" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_POTT_Rx_IED_L69" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L69" desc="POTT remote-bus teleprotection permissive trip from IED_L69 (Bus 6)"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="PDIS" inst="1" lnType="PDIS_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_L57" type="7SL87" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SL87 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_L57" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_L57_MMS"/>
            <GSEControl name="gcb_IED_L57" appID="0023" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_T2" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_T2" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_T2" desc="50BF Breaker Failure GOOSE back-trip from IED_T2 on B7"/>
              <ExtRef iedName="IED_L45" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L45" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L45" desc="50BF Breaker Failure GOOSE back-trip from IED_L45 on B5"/>
              <ExtRef iedName="IED_L78" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L78" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L78" desc="50BF Breaker Failure GOOSE back-trip from IED_L78 on B7"/>
              <ExtRef iedName="IED_F5" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_F5" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_F5" desc="50BF Breaker Failure GOOSE back-trip from IED_F5 on B5"/>
              <ExtRef iedName="IED_L78" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_87L_Rx_IED_L78" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L78" desc="87L remote-bus teleprotection permissive trip from IED_L78 (Bus 7)"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PDIS" inst="1" lnType="PDIS_SIP5"/>
          <LN lnClass="PDIF" inst="1" lnType="PDIF_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_L69" type="7SL87" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SL87 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_L69" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_L69_MMS"/>
            <GSEControl name="gcb_IED_L69" appID="0024" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_T3" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_T3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_T3" desc="50BF Breaker Failure GOOSE back-trip from IED_T3 on B9"/>
              <ExtRef iedName="IED_L46" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L46" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L46" desc="50BF Breaker Failure GOOSE back-trip from IED_L46 on B6"/>
              <ExtRef iedName="IED_L89" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L89" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L89" desc="50BF Breaker Failure GOOSE back-trip from IED_L89 on B9"/>
              <ExtRef iedName="IED_F6" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_F6" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_F6" desc="50BF Breaker Failure GOOSE back-trip from IED_F6 on B6"/>
              <ExtRef iedName="IED_L89" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_87L_Rx_IED_L89" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L89" desc="87L remote-bus teleprotection permissive trip from IED_L89 (Bus 9)"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PDIS" inst="1" lnType="PDIS_SIP5"/>
          <LN lnClass="PDIF" inst="1" lnType="PDIF_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_L78" type="7SA87" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SA87 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_L78" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_L78_MMS"/>
            <GSEControl name="gcb_IED_L78" appID="0025" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_T2" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_T2" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_T2" desc="50BF Breaker Failure GOOSE back-trip from IED_T2 on B7"/>
              <ExtRef iedName="IED_L57" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L57" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L57" desc="50BF Breaker Failure GOOSE back-trip from IED_L57 on B7"/>
              <ExtRef iedName="IED_L89" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L89" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L89" desc="50BF Breaker Failure GOOSE back-trip from IED_L89 on B8"/>
              <ExtRef iedName="IED_F8" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_F8" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_F8" desc="50BF Breaker Failure GOOSE back-trip from IED_F8 on B8"/>
              <ExtRef iedName="IED_L89" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_POTT_Rx_IED_L89" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L89" desc="POTT remote-bus teleprotection permissive trip from IED_L89 (Bus 8)"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="PDIS" inst="1" lnType="PDIS_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_L89" type="7SA87" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SA87 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_L89" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_L89_MMS"/>
            <GSEControl name="gcb_IED_L89" appID="0026" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_T3" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_T3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_T3" desc="50BF Breaker Failure GOOSE back-trip from IED_T3 on B9"/>
              <ExtRef iedName="IED_L69" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L69" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L69" desc="50BF Breaker Failure GOOSE back-trip from IED_L69 on B9"/>
              <ExtRef iedName="IED_L78" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L78" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L78" desc="50BF Breaker Failure GOOSE back-trip from IED_L78 on B8"/>
              <ExtRef iedName="IED_F8" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_F8" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_F8" desc="50BF Breaker Failure GOOSE back-trip from IED_F8 on B8"/>
              <ExtRef iedName="IED_L69" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_POTT_Rx_IED_L69" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L69" desc="POTT remote-bus teleprotection permissive trip from IED_L69 (Bus 9)"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="PDIS" inst="1" lnType="PDIS_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_F5" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_F5" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_F5_MMS"/>
            <GSEControl name="gcb_IED_F5" appID="0031" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_L45" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L45" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L45" desc="50BF Breaker Failure GOOSE back-trip from IED_L45 on B5"/>
              <ExtRef iedName="IED_L57" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L57" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L57" desc="50BF Breaker Failure GOOSE back-trip from IED_L57 on B5"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_F6" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_F6" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_F6_MMS"/>
            <GSEControl name="gcb_IED_F6" appID="0032" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_L46" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L46" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L46" desc="50BF Breaker Failure GOOSE back-trip from IED_L46 on B6"/>
              <ExtRef iedName="IED_L69" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L69" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L69" desc="50BF Breaker Failure GOOSE back-trip from IED_L69 on B6"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <IED name="IED_F8" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
    <AccessPoint name="AP1">
      <Server>
        <Authentication/>
        <LDevice inst="CTRL">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5">
            <DataSet name="DS_GOOSE_TRIP">
              <FCDA ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" fc="ST"/>
              <FCDA ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" fc="ST"/>
              <FCDA ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" fc="ST"/>
            </DataSet>
            <ReportControl name="rcb_IED_F8" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_F8_MMS"/>
            <GSEControl name="gcb_IED_F8" appID="0033" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_L78" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L78" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L78" desc="50BF Breaker Failure GOOSE back-trip from IED_L78 on B8"/>
              <ExtRef iedName="IED_L89" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_L89" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_L89" desc="50BF Breaker Failure GOOSE back-trip from IED_L89 on B8"/>
            </Inputs>
          </LN0>
          <LN lnClass="LPHD" inst="1" lnType="LPHD_SIP5"/>
          <LN lnClass="XCBR" inst="1" lnType="XCBR_SIP5"/>
          <LN lnClass="CSWI" inst="1" lnType="CSWI_SIP5"/>
          <LN lnClass="CILO" inst="1" lnType="CILO_SIP5"/>
          <LN lnClass="RSYN" inst="1" lnType="RSYN_SIP5"/>
        </LDevice>
        <LDevice inst="MEAS">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="MMXU" inst="1" lnType="MMXU_SIP5"/>
        </LDevice>
        <LDevice inst="PROT">
          <LN0 lnClass="LLN0" inst="" lnType="LLN0_SIP5"/>
          <LN lnClass="PTRC" inst="1" lnType="PTRC_SIP5"/>
          <LN lnClass="PTOC" inst="1" lnType="PTOC_SIP5"/>
          <LN lnClass="PIOC" inst="1" lnType="PIOC_SIP5"/>
          <LN lnClass="RREC" inst="1" lnType="RREC_SIP5"/>
          <LN lnClass="RBRF" inst="1" lnType="RBRF_SIP5"/>
        </LDevice>
      </Server>
    </AccessPoint>
  </IED>
  <DataTypeTemplates>
    <LNodeType id="LLN0_SIP5" lnClass="LLN0">
      <DO name="Mod" type="ENC"/>
      <DO name="Beh" type="ENS"/>
      <DO name="Health" type="ENS"/>
    </LNodeType>
    <LNodeType id="LPHD_SIP5" lnClass="LPHD">
      <DO name="PhyHealth" type="ENS"/>
    </LNodeType>
    <LNodeType id="MMXU_SIP5" lnClass="MMXU">
      <DO name="A" type="WYE"/>
      <DO name="PhV" type="WYE"/>
      <DO name="TotW" type="MV"/>
      <DO name="Hz" type="MV"/>
    </LNodeType>
    <LNodeType id="XCBR_SIP5" lnClass="XCBR">
      <DO name="Pos" type="DPC"/>
      <DO name="BlkOpn" type="SPC"/>
      <DO name="BlkCls" type="SPC"/>
    </LNodeType>
    <LNodeType id="CSWI_SIP5" lnClass="CSWI">
      <DO name="Pos" type="DPC"/>
    </LNodeType>
    <LNodeType id="CILO_SIP5" lnClass="CILO">
      <DO name="EnaOpn" type="SPS"/>
      <DO name="EnaCls" type="SPS"/>
    </LNodeType>
    <LNodeType id="RSYN_SIP5" lnClass="RSYN">
      <DO name="Rel" type="SPS"/>
    </LNodeType>
    <LNodeType id="PTOC_SIP5" lnClass="PTOC">
      <DO name="Str" type="ACD"/>
      <DO name="Op" type="ACT"/>
    </LNodeType>
    <LNodeType id="PIOC_SIP5" lnClass="PIOC">
      <DO name="Str" type="ACD"/>
      <DO name="Op" type="ACT"/>
    </LNodeType>
    <LNodeType id="PDIS_SIP5" lnClass="PDIS">
      <DO name="Str" type="ACD"/>
      <DO name="Op" type="ACT"/>
    </LNodeType>
    <LNodeType id="PDIF_SIP5" lnClass="PDIF">
      <DO name="Str" type="ACD"/>
      <DO name="Op" type="ACT"/>
    </LNodeType>
    <LNodeType id="RREC_SIP5" lnClass="RREC">
      <DO name="Op" type="ACT"/>
      <DO name="AutoRecSt" type="ENS"/>
    </LNodeType>
    <LNodeType id="RBRF_SIP5" lnClass="RBRF">
      <DO name="OpEx" type="ACT"/>
      <DO name="OpIn" type="ACT"/>
    </LNodeType>
    <LNodeType id="PTRC_SIP5" lnClass="PTRC">
      <DO name="Tr" type="ACT"/>
    </LNodeType>
    <DOType id="ENC" cdc="ENC">
      <DA name="mag" fc="MX" bType="Struct" type="AnalogueValue"/>
    </DOType>
    <DOType id="ENS" cdc="ENS">
      <DA name="mag" fc="MX" bType="Struct" type="AnalogueValue"/>
    </DOType>
    <DOType id="WYE" cdc="WYE">
      <DA name="mag" fc="MX" bType="Struct" type="AnalogueValue"/>
    </DOType>
    <DOType id="MV" cdc="MV">
      <DA name="mag" fc="MX" bType="Struct" type="AnalogueValue"/>
    </DOType>
    <DOType id="DPC" cdc="DPC">
      <DA name="stVal" fc="ST" bType="Dbpos"/>
    </DOType>
    <DOType id="SPC" cdc="SPC">
      <DA name="mag" fc="MX" bType="Struct" type="AnalogueValue"/>
    </DOType>
    <DOType id="SPS" cdc="SPS">
      <DA name="stVal" fc="ST" bType="BOOLEAN"/>
    </DOType>
    <DOType id="ACD" cdc="ACD">
      <DA name="general" fc="ST" bType="BOOLEAN"/>
    </DOType>
    <DOType id="ACT" cdc="ACT">
      <DA name="general" fc="ST" bType="BOOLEAN"/>
    </DOType>
  </DataTypeTemplates>
</SCL>
