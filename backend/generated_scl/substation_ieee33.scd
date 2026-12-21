<?xml version='1.0' encoding='UTF-8'?>
<SCL xmlns="http://www.iec.ch/61850/2003/SCL" version="2007" revision="B" release="4">
  <Header id="IEEE33_IEC_SCD" version="1.0" revision="2" toolID="IEC-SIPROTEC5-SCADA">
    <History>
      <Hitem version="1.0" revision="2" when="2026-12-21T20:20:46Z" who="Automation Engineer" what="Generated IEC 61850-6 Edition 2.1 SCD with GOOSE ExtRef subscriptions"/>
    </History>
  </Header>
  <Substation name="SUB_IEEE33_IEC" desc="IEEE 33-Bus (IEC 12.66 kV / 50 Hz)">
    <VoltageLevel name="VL_12kV" nomFreq="50">
      <Voltage multiplier="k" unit="V">12.66</Voltage>
      <Bay name="IED_M1_2" desc="SUB-1 Incomer (B1-2)">
        <ConductingEquipment name="CB_B1_2" type="CBR" desc="Q1 Main Incomer (1-2)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_M1_2" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_M2_3" desc="Trunk Bay (B2-3)">
        <ConductingEquipment name="CB_B2_3" type="CBR" desc="Q2 Trunk Sec (2-3)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_M2_3" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_M6_7" desc="Recloser Bay (B6-7)">
        <ConductingEquipment name="CB_B6_7" type="CBR" desc="Q3 Recloser (6-7)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_M6_7" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_LAT19" desc="Lateral 19 (B2-19)">
        <ConductingEquipment name="CB_B2_19" type="CBR" desc="Q4 Lateral 19 (2-19)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_LAT19" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_LAT23" desc="Lateral 23 (B3-23)">
        <ConductingEquipment name="CB_B3_23" type="CBR" desc="Q5 Lateral 23 (3-23)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_LAT23" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_LAT26" desc="Lateral 26 (B6-26)">
        <ConductingEquipment name="CB_B6_26" type="CBR" desc="Q6 Lateral 26 (6-26)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_LAT26" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
      <Bay name="IED_FLISR_TIE" desc="Tie-Switch Group TS1-TS5">
        <ConductingEquipment name="CB_TS1" type="CBR" desc="Tie-SW TS1 (8-21)">
          <LNode lnInst="1" lnClass="XCBR" iedName="IED_FLISR_TIE" ldInst="CTRL"/>
        </ConductingEquipment>
      </Bay>
    </VoltageLevel>
  </Substation>
  <Communication>
    <SubNetwork name="IEC61850_StationBus" type="8-MMS">
      <ConnectedAP iedName="IED_M1_2" apName="AP1">
        <Address>
          <P type="IP">10.33.1.11</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_M1_2">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:11</P>
            <P type="APPID">0111</P>
            <P type="VLAN-ID">101</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_M2_3" apName="AP1">
        <Address>
          <P type="IP">10.33.1.12</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_M2_3">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:12</P>
            <P type="APPID">0112</P>
            <P type="VLAN-ID">102</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_M6_7" apName="AP1">
        <Address>
          <P type="IP">10.33.1.13</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_M6_7">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:13</P>
            <P type="APPID">0113</P>
            <P type="VLAN-ID">103</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_LAT19" apName="AP1">
        <Address>
          <P type="IP">10.33.1.14</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_LAT19">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:14</P>
            <P type="APPID">0114</P>
            <P type="VLAN-ID">104</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_LAT23" apName="AP1">
        <Address>
          <P type="IP">10.33.1.15</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_LAT23">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:15</P>
            <P type="APPID">0115</P>
            <P type="VLAN-ID">105</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_LAT26" apName="AP1">
        <Address>
          <P type="IP">10.33.1.16</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_LAT26">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:16</P>
            <P type="APPID">0116</P>
            <P type="VLAN-ID">106</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
      <ConnectedAP iedName="IED_FLISR_TIE" apName="AP1">
        <Address>
          <P type="IP">10.33.1.20</P>
          <P type="IP-SUBNET">255.255.255.0</P>
          <P type="IP-GATEWAY">10.33.1.1</P>
        </Address>
        <GSE ldInst="CTRL" cbName="gcb_IED_FLISR_TIE">
          <Address>
            <P type="MAC-Address">01:0C:CD:01:01:20</P>
            <P type="APPID">0120</P>
            <P type="VLAN-ID">107</P>
            <P type="VLAN-PRIORITY">4</P>
          </Address>
          <MinTime unit="s" multiplier="m">2</MinTime>
          <MaxTime unit="s" multiplier="m">1000</MaxTime>
        </GSE>
      </ConnectedAP>
    </SubNetwork>
  </Communication>
  <IED name="IED_M1_2" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_M1_2" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_M1_2_MMS"/>
            <GSEControl name="gcb_IED_M1_2" appID="0111" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_M2_3" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_M2_3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M2_3" desc="50BF Breaker Failure GOOSE back-trip from IED_M2_3 on B2"/>
              <ExtRef iedName="IED_LAT19" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_LAT19" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT19" desc="50BF Breaker Failure GOOSE back-trip from IED_LAT19 on B2"/>
              <ExtRef iedName="IED_FLISR_TIE" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_TieStatus_Rx" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_FLISR_TIE" desc="FLISR tie-switch closure status interlock from IED_FLISR_TIE"/>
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
  <IED name="IED_M2_3" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_M2_3" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_M2_3_MMS"/>
            <GSEControl name="gcb_IED_M2_3" appID="0112" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_M1_2" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_M1_2" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M1_2" desc="50BF Breaker Failure GOOSE back-trip from IED_M1_2 on B2"/>
              <ExtRef iedName="IED_LAT19" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_LAT19" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT19" desc="50BF Breaker Failure GOOSE back-trip from IED_LAT19 on B2"/>
              <ExtRef iedName="IED_LAT23" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_LAT23" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT23" desc="50BF Breaker Failure GOOSE back-trip from IED_LAT23 on B3"/>
              <ExtRef iedName="IED_FLISR_TIE" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_TieStatus_Rx" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_FLISR_TIE" desc="FLISR tie-switch closure status interlock from IED_FLISR_TIE"/>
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
  <IED name="IED_M6_7" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_M6_7" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_M6_7_MMS"/>
            <GSEControl name="gcb_IED_M6_7" appID="0113" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_LAT26" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_LAT26" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT26" desc="50BF Breaker Failure GOOSE back-trip from IED_LAT26 on B6"/>
              <ExtRef iedName="IED_FLISR_TIE" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_TieStatus_Rx" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_FLISR_TIE" desc="FLISR tie-switch closure status interlock from IED_FLISR_TIE"/>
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
  <IED name="IED_LAT19" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_LAT19" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_LAT19_MMS"/>
            <GSEControl name="gcb_IED_LAT19" appID="0114" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_M1_2" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_M1_2" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M1_2" desc="50BF Breaker Failure GOOSE back-trip from IED_M1_2 on B2"/>
              <ExtRef iedName="IED_M2_3" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_M2_3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M2_3" desc="50BF Breaker Failure GOOSE back-trip from IED_M2_3 on B2"/>
              <ExtRef iedName="IED_FLISR_TIE" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_TieStatus_Rx" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_FLISR_TIE" desc="FLISR tie-switch closure status interlock from IED_FLISR_TIE"/>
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
  <IED name="IED_LAT23" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_LAT23" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_LAT23_MMS"/>
            <GSEControl name="gcb_IED_LAT23" appID="0115" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_M2_3" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_M2_3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M2_3" desc="50BF Breaker Failure GOOSE back-trip from IED_M2_3 on B3"/>
              <ExtRef iedName="IED_FLISR_TIE" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_TieStatus_Rx" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_FLISR_TIE" desc="FLISR tie-switch closure status interlock from IED_FLISR_TIE"/>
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
  <IED name="IED_LAT26" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_LAT26" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_LAT26_MMS"/>
            <GSEControl name="gcb_IED_LAT26" appID="0116" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_M6_7" ldInst="PROT" lnClass="RBRF" lnInst="1" doName="OpEx" daName="general" intAddr="CFC_50BF_Rx_IED_M6_7" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M6_7" desc="50BF Breaker Failure GOOSE back-trip from IED_M6_7 on B6"/>
              <ExtRef iedName="IED_FLISR_TIE" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_TieStatus_Rx" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_FLISR_TIE" desc="FLISR tie-switch closure status interlock from IED_FLISR_TIE"/>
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
  <IED name="IED_FLISR_TIE" type="7SJ85" manufacturer="Siemens" configVersion="SIPROTEC5-V9.80" desc="Siemens SIPROTEC 5 7SJ85 Protection &amp; Automation IED">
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
            <ReportControl name="rcb_IED_FLISR_TIE" datSet="DS_GOOSE_TRIP" confRev="1" rptID="IED_FLISR_TIE_MMS"/>
            <GSEControl name="gcb_IED_FLISR_TIE" appID="0120" datSet="DS_GOOSE_TRIP" confRev="1" type="GOOSE"/>
            <Inputs>
              <ExtRef iedName="IED_M1_2" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_FLISR_Trip_IED_M1_2" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M1_2" desc="FLISR fault isolation trigger from IED_M1_2"/>
              <ExtRef iedName="IED_M1_2" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_Pos_IED_M1_2" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M1_2" desc="FLISR breaker position supervision from IED_M1_2"/>
              <ExtRef iedName="IED_M2_3" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_FLISR_Trip_IED_M2_3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M2_3" desc="FLISR fault isolation trigger from IED_M2_3"/>
              <ExtRef iedName="IED_M2_3" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_Pos_IED_M2_3" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M2_3" desc="FLISR breaker position supervision from IED_M2_3"/>
              <ExtRef iedName="IED_M6_7" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_FLISR_Trip_IED_M6_7" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M6_7" desc="FLISR fault isolation trigger from IED_M6_7"/>
              <ExtRef iedName="IED_M6_7" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_Pos_IED_M6_7" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_M6_7" desc="FLISR breaker position supervision from IED_M6_7"/>
              <ExtRef iedName="IED_LAT19" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_FLISR_Trip_IED_LAT19" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT19" desc="FLISR fault isolation trigger from IED_LAT19"/>
              <ExtRef iedName="IED_LAT19" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_Pos_IED_LAT19" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT19" desc="FLISR breaker position supervision from IED_LAT19"/>
              <ExtRef iedName="IED_LAT23" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_FLISR_Trip_IED_LAT23" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT23" desc="FLISR fault isolation trigger from IED_LAT23"/>
              <ExtRef iedName="IED_LAT23" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_Pos_IED_LAT23" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT23" desc="FLISR breaker position supervision from IED_LAT23"/>
              <ExtRef iedName="IED_LAT26" ldInst="PROT" lnClass="PTRC" lnInst="1" doName="Tr" daName="general" intAddr="CFC_FLISR_Trip_IED_LAT26" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT26" desc="FLISR fault isolation trigger from IED_LAT26"/>
              <ExtRef iedName="IED_LAT26" ldInst="CTRL" lnClass="XCBR" lnInst="1" doName="Pos" daName="stVal" intAddr="CFC_FLISR_Pos_IED_LAT26" serviceType="GOOSE" srcLDInst="CTRL" srcLNClass="LLN0" srcCBName="gcb_IED_LAT26" desc="FLISR breaker position supervision from IED_LAT26"/>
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
