/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package commonTasks.dto;

import dal.Medecin;
import dal.MvtTransaction;
import dal.TClient;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClient;
import dal.TPreenregistrementDetail;
import dal.TRemise;
import dal.TTypeReglement;
import dal.TTypeVente;
import dal.TUser;
import dal.VenteReglement;
import java.io.Serializable;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import util.DateConverter;

/**
 *
 * @author Kobena
 */
public class VenteDTO implements Serializable {

    private static final long serialVersionUID = 1L;
    private final SimpleDateFormat dateFormat = new SimpleDateFormat("dd/MM/yyyy");
    private final SimpleDateFormat heureFormat = new SimpleDateFormat("HH:mm");
    private String lgPREENREGISTREMENTID;
    private String strREF;
    private String strREFTICKET;
    private Integer intPRICE;
    private Integer montantTva;
    private Integer intPRICEREMISE;
    private String strTYPEVENTE;
    private Integer intCUSTPART;
    private Integer remiseDepot = 0;
    private Integer montantPaye = 0;// arrondi de la caisse
    private String dtUPDATED;
    private String heure;
    /**
     * Date et heure de CREATION de la vente (« 02/09/2026 14:35 »), rappelees en bas de l'ecran de vente. Champ a part
     * : « dtCREATED » existe deja mais plusieurs constructeurs le remplissent avec la date de mise a jour, et des
     * ecrans en dependent.
     */
    private String dateHeureCreation;
    private String dtCLOTUREAVOIR;
    private String userValidateur;
    private String strSTATUT;
    private String strREFBON;
    private String lgUPDATEDBY;
    private String dtCREATED;
    private String HEUREVENTE;
    private String lgREMISEID;
    private String lgUSERVENDEURID;
    private String lgTYPEVENTEID;
    private String lgNATUREVENTEID;
    private String userFullName;
    private String userVendeurName;
    private AyantDroitDTO ayantDroit;
    private ClientDTO client;
    private boolean cancel;
    private boolean avoir;
    private boolean sansbon;
    private boolean beCancel = false;
    private boolean modification;
    private boolean canexport = false;
    private String dateAnnulation;
    private String typeRemiseId;
    private String details = " ";
    private String userCaissierName;
    private String lgUSERCAISSIERID;
    private List<TiersPayantParams> tierspayants = new ArrayList<>();
    private List<VenteDetailsDTO> items = new ArrayList<>();
    private MagasinDTO magasin;
    private String lgTYPEDEPOTID;
    private String lgCLIENTID;
    private String strNAME;
    private String gerantFullName;
    private String lgEMPLACEMENTID;
    private String desciptiontypedepot;
    private String clientFullName;
    /** Le numero du client pour l'ordonnancier (retour du 05/11) : voir {@link #numeroClient}. */
    private String clientNumero;
    private String strTYPEVENTENAME;
    private String mvdate;
    private boolean copy = false;
    /** Cas 1 du 03/11/2026 : identifiant et reference de la vente nee de la meme saisie (null sinon). */
    private String venteLiee;
    /* plan du 21/11, point 11 : message d'avoir de la vente (liste des avoirs) */
    private String messageEtat;
    private String messageCanal;
    private String messageDate;
    private String messageMotif;

    public String getMessageEtat() {
        return messageEtat;
    }

    public void setMessageEtat(String messageEtat) {
        this.messageEtat = messageEtat;
    }

    public String getMessageCanal() {
        return messageCanal;
    }

    public void setMessageCanal(String messageCanal) {
        this.messageCanal = messageCanal;
    }

    public String getMessageDate() {
        return messageDate;
    }

    public void setMessageDate(String messageDate) {
        this.messageDate = messageDate;
    }

    public String getMessageMotif() {
        return messageMotif;
    }

    public void setMessageMotif(String messageMotif) {
        this.messageMotif = messageMotif;
    }

    private String venteLieeRef;

    public String getVenteLiee() {
        return venteLiee;
    }

    public void setVenteLiee(String venteLiee) {
        this.venteLiee = venteLiee;
    }

    public String getVenteLieeRef() {
        return venteLieeRef;
    }

    public void setVenteLieeRef(String venteLieeRef) {
        this.venteLieeRef = venteLieeRef;
    }

    private Integer intPRICERESTE;
    private String medecinId;
    private String nom;
    private String numOrder;
    /** Plan du 29/11, point 14 : numero du registre de l'ordonnancier, saisi ; null si aucun. */
    private Integer numeroRegistre;
    private String commentaire;
    private boolean modificationClientTp;
    private List<VenteReglementReportDTO> reglements = new ArrayList<>();
    private boolean modificationVenteDate;
    private int caution;

    public boolean isModificationVenteDate() {
        return modificationVenteDate;
    }

    public VenteDTO setModificationVenteDate(boolean modificationVenteDate) {
        this.modificationVenteDate = modificationVenteDate;
        return this;
    }

    public List<VenteReglementReportDTO> getReglements() {
        return reglements;
    }

    public void setReglements(List<VenteReglementReportDTO> reglements) {
        this.reglements = reglements;
    }

    public VenteDTO canexport(boolean canexport) {
        this.canexport = canexport;
        return this;
    }

    public boolean isModificationClientTp() {
        return modificationClientTp;
    }

    public boolean isCanexport() {
        return canexport;
    }

    public void setCanexport(boolean canexport) {
        this.canexport = canexport;
    }

    public void setModificationClientTp(boolean modificationClientTp) {
        this.modificationClientTp = modificationClientTp;
    }

    public String getCommentaire() {
        return commentaire;
    }

    public void setCommentaire(String commentaire) {
        this.commentaire = commentaire;
    }

    public String getMedecinId() {
        return medecinId;
    }

    public void setMedecinId(String medecinId) {
        this.medecinId = medecinId;
    }

    public String getNom() {
        return nom;
    }

    public void setNom(String nom) {
        this.nom = nom;
    }

    public String getNumOrder() {
        return numOrder;
    }

    public void setNumOrder(String numOrder) {
        this.numOrder = numOrder;
    }

    public Integer getNumeroRegistre() {
        return numeroRegistre;
    }

    public void setNumeroRegistre(Integer numeroRegistre) {
        this.numeroRegistre = numeroRegistre;
    }

    public List<VenteDetailsDTO> getItems() {
        return items;
    }

    public void setItems(List<VenteDetailsDTO> items) {
        this.items = items;
    }

    public Integer getMontantPaye() {
        return montantPaye;
    }

    public boolean isCopy() {
        return copy;
    }

    public void setCopy(boolean copy) {
        this.copy = copy;
    }

    public void setMontantPaye(Integer montantPaye) {
        this.montantPaye = montantPaye;
    }

    public String getStrTYPEVENTENAME() {
        return strTYPEVENTENAME;
    }

    public String getDateAnnulation() {
        return dateAnnulation;
    }

    public void setDateAnnulation(String dateAnnulation) {
        this.dateAnnulation = dateAnnulation;
    }

    public boolean isModification() {
        return modification;
    }

    public void setModification(boolean modification) {
        this.modification = modification;
    }

    public void setStrTYPEVENTENAME(String strTYPEVENTENAME) {
        this.strTYPEVENTENAME = strTYPEVENTENAME;
    }

    public boolean isBeCancel() {
        return beCancel;
    }

    public String getClientNumero() {
        return clientNumero;
    }

    public void setClientNumero(String clientNumero) {
        this.clientNumero = clientNumero;
    }

    /**
     * Le numero par lequel on joint un client de l'ordonnancier (reponse du 05/11) : son telephone ; pour un client qui
     * n'est pas standard (assurance, carnet), son adresse quand il n'a pas de telephone. Un client standard sans
     * telephone n'a pas de numero : son adresse n'est pas reprise.
     */
    public static String numeroClient(String typeClientId, String telephone, String adresse) {
        if (telephone != null && !telephone.trim().isEmpty()) {
            return telephone.trim();
        }
        if ("6".equals(typeClientId) || adresse == null) {
            return "";
        }
        return adresse.trim();
    }

    /**
     * Le numero imprime sur la liste des avoirs : telephone de la fiche, sinon celui note sur la vente, sinon l'adresse
     * de la fiche seulement si c'est un numero (retour du 27/12 : jamais une adresse postale apres « Tel. »).
     */
    public static String numeroAvoir(String typeClientId, String telephone, String adresse, String telephoneVente) {
        if (telephone != null && !telephone.trim().isEmpty()) {
            return telephone.trim();
        }
        if (telephoneVente != null && !telephoneVente.trim().isEmpty()) {
            return telephoneVente.trim();
        }
        String a = numeroClient(typeClientId, null, adresse);
        return a.matches("\\+?[\\d .\\-/]{8,}") ? a : "";
    }

    public String getClientFullName() {
        return clientFullName;
    }

    public void setClientFullName(String clientFullName) {
        this.clientFullName = clientFullName;
    }

    public void setBeCancel(boolean beCancel) {
        this.beCancel = beCancel;
    }

    public boolean isSansbon() {
        return sansbon;
    }

    public void setSansbon(boolean sansbon) {
        this.sansbon = sansbon;
    }

    public boolean isCancel() {
        return cancel;
    }

    public void setCancel(boolean cancel) {
        this.cancel = cancel;
    }

    public boolean isAvoir() {
        return avoir;
    }

    public void setAvoir(boolean avoir) {
        this.avoir = avoir;
    }

    public String getLgCLIENTID() {
        return lgCLIENTID;
    }

    public String getLgUSERCAISSIERID() {
        return lgUSERCAISSIERID;
    }

    public void setLgUSERCAISSIERID(String lgUSERCAISSIERID) {
        this.lgUSERCAISSIERID = lgUSERCAISSIERID;
    }

    public void setLgCLIENTID(String lgCLIENTID) {
        this.lgCLIENTID = lgCLIENTID;
    }

    public String getTypeRemiseId() {
        return typeRemiseId;
    }

    public String getDesciptiontypedepot() {
        return desciptiontypedepot;
    }

    public void setDesciptiontypedepot(String desciptiontypedepot) {
        this.desciptiontypedepot = desciptiontypedepot;
    }

    public String getUserCaissierName() {
        return userCaissierName;
    }

    public void setUserCaissierName(String userCaissierName) {
        this.userCaissierName = userCaissierName;
    }

    public Integer getRemiseDepot() {
        return remiseDepot;
    }

    public void setRemiseDepot(Integer remiseDepot) {
        this.remiseDepot = remiseDepot;
    }

    public String getLgEMPLACEMENTID() {
        return lgEMPLACEMENTID;
    }

    public void setLgEMPLACEMENTID(String lgEMPLACEMENTID) {
        this.lgEMPLACEMENTID = lgEMPLACEMENTID;
    }

    public String getUserFullName() {
        return userFullName;
    }

    public String getLgTYPEDEPOTID() {
        return lgTYPEDEPOTID;
    }

    public void setLgTYPEDEPOTID(String lgTYPEDEPOTID) {
        this.lgTYPEDEPOTID = lgTYPEDEPOTID;
    }

    public String getStrNAME() {
        return strNAME;
    }

    public void setStrNAME(String strNAME) {
        this.strNAME = strNAME;
    }

    public String getGerantFullName() {
        return gerantFullName;
    }

    public void setGerantFullName(String gerantFullName) {
        this.gerantFullName = gerantFullName;
    }

    public void setUserFullName(String userFullName) {
        this.userFullName = userFullName;
    }

    public String getDetails() {
        return details;
    }

    public void setDetails(String details) {
        this.details = details;
    }

    public void setTypeRemiseId(String typeRemiseId) {
        this.typeRemiseId = typeRemiseId;
    }

    public String getLgPREENREGISTREMENTID() {
        return lgPREENREGISTREMENTID;
    }

    public void setLgPREENREGISTREMENTID(String lgPREENREGISTREMENTID) {
        this.lgPREENREGISTREMENTID = lgPREENREGISTREMENTID;
    }

    public String getStrREF() {
        return strREF;
    }

    public void setStrREF(String strREF) {
        this.strREF = strREF;
    }

    public String getStrREFTICKET() {
        return strREFTICKET;
    }

    public void setStrREFTICKET(String strREFTICKET) {
        this.strREFTICKET = strREFTICKET;
    }

    public Integer getIntPRICE() {
        return intPRICE;
    }

    public void setIntPRICE(Integer intPRICE) {
        this.intPRICE = intPRICE;
    }

    public Integer getIntPRICEREMISE() {
        return intPRICEREMISE;
    }

    public void setIntPRICEREMISE(Integer intPRICEREMISE) {
        this.intPRICEREMISE = intPRICEREMISE;
    }

    public String getStrTYPEVENTE() {
        return strTYPEVENTE;
    }

    public void setStrTYPEVENTE(String strTYPEVENTE) {
        this.strTYPEVENTE = strTYPEVENTE;
    }

    public Integer getIntCUSTPART() {
        return intCUSTPART;
    }

    public void setIntCUSTPART(Integer intCUSTPART) {
        this.intCUSTPART = intCUSTPART;
    }

    public String getDtUPDATED() {
        return dtUPDATED;
    }

    public void setDtUPDATED(String dtUPDATED) {
        this.dtUPDATED = dtUPDATED;
    }

    /** Poste d'ou la vente a ete saisie, et poste de l'encaissement (colonne « P » des ventes terminees). */
    private String posteSaisie, posteEncaissement;

    public String getPosteSaisie() {
        return posteSaisie;
    }

    public void setPosteSaisie(String posteSaisie) {
        this.posteSaisie = posteSaisie;
    }

    public String getPosteEncaissement() {
        return posteEncaissement;
    }

    public void setPosteEncaissement(String posteEncaissement) {
        this.posteEncaissement = posteEncaissement;
    }

    public String getHeure() {
        return heure;
    }

    public void setHeure(String heure) {
        this.heure = heure;
    }

    public String getDateHeureCreation() {
        return dateHeureCreation;
    }

    public void setDateHeureCreation(String dateHeureCreation) {
        this.dateHeureCreation = dateHeureCreation;
    }

    public String getDtCLOTUREAVOIR() {
        return dtCLOTUREAVOIR;
    }

    public void setDtCLOTUREAVOIR(String dtCLOTUREAVOIR) {
        this.dtCLOTUREAVOIR = dtCLOTUREAVOIR;
    }

    public String getUserValidateur() {
        return userValidateur;
    }

    public void setUserValidateur(String userValidateur) {
        this.userValidateur = userValidateur;
    }

    public String getStrSTATUT() {
        return strSTATUT;
    }

    public void setStrSTATUT(String strSTATUT) {
        this.strSTATUT = strSTATUT;
    }

    public String getStrREFBON() {
        return strREFBON;
    }

    public void setStrREFBON(String strREFBON) {
        this.strREFBON = strREFBON;
    }

    public String getLgREMISEID() {
        return lgREMISEID;
    }

    public void setLgREMISEID(String lgREMISEID) {
        this.lgREMISEID = lgREMISEID;
    }

    public String getLgUSERVENDEURID() {
        return lgUSERVENDEURID;
    }

    public void setLgUSERVENDEURID(String lgUSERVENDEURID) {
        this.lgUSERVENDEURID = lgUSERVENDEURID;
    }

    public String getLgTYPEVENTEID() {
        return lgTYPEVENTEID;
    }

    public void setLgTYPEVENTEID(String lgTYPEVENTEID) {
        this.lgTYPEVENTEID = lgTYPEVENTEID;
    }

    public String getLgNATUREVENTEID() {
        return lgNATUREVENTEID;
    }

    public void setLgNATUREVENTEID(String lgNATUREVENTEID) {
        this.lgNATUREVENTEID = lgNATUREVENTEID;
    }

    public AyantDroitDTO getAyantDroit() {
        return ayantDroit;
    }

    public void setAyantDroit(AyantDroitDTO ayantDroit) {
        this.ayantDroit = ayantDroit;
    }

    public ClientDTO getClient() {
        return client;
    }

    public void setClient(ClientDTO client) {
        this.client = client;
    }

    public List<TiersPayantParams> getTierspayants() {
        return tierspayants;
    }

    public void setTierspayants(List<TiersPayantParams> tierspayants) {
        this.tierspayants = tierspayants;
    }

    public Integer getIntPRICERESTE() {
        return intPRICERESTE;
    }

    public void setIntPRICERESTE(Integer intPRICERESTE) {
        this.intPRICERESTE = intPRICERESTE;
    }

    @Override
    public int hashCode() {
        int hash = 5;
        hash = 53 * hash + Objects.hashCode(this.lgPREENREGISTREMENTID);
        return hash;
    }

    @Override
    public boolean equals(Object obj) {
        if (this == obj) {
            return true;
        }
        if (obj == null) {
            return false;
        }
        if (getClass() != obj.getClass()) {
            return false;
        }
        final VenteDTO other = (VenteDTO) obj;
        return Objects.equals(this.lgPREENREGISTREMENTID, other.lgPREENREGISTREMENTID);
    }

    public VenteDTO() {
    }

    public VenteDTO(TPreenregistrement tp, List<TiersPayantParams> tierspayants, AyantDroitDTO ayantDroit,
            ClientDTO client, List<TPreenregistrementDetail> tpds) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        // Rechargement d'une vente sur l'ecran de vente : date et heure de creation rappelees en bas.
        this.dateHeureCreation = util.DateCommonUtils.formatDateHeureCreation(tp.getDtCREATED());
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.strREFBON = tp.getStrREFBON();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        try {
            TRemise remise = tp.getRemise();
            this.lgREMISEID = remise.getLgREMISEID();
            this.typeRemiseId = remise.getLgTYPEREMISEID().getLgTYPEREMISEID();
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userFullName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
        } catch (Exception e) {
        }
        try {
            TTypeVente typeVente = tp.getLgTYPEVENTEID();
            this.strTYPEVENTENAME = typeVente.getStrNAME();
            this.lgTYPEVENTEID = typeVente.getLgTYPEVENTEID();
        } catch (Exception e) {
        }
        try {
            this.lgNATUREVENTEID = tp.getLgNATUREVENTEID().getLgNATUREVENTEID();
        } catch (Exception e) {
        }
        this.tierspayants = tierspayants;
        this.ayantDroit = ayantDroit;
        this.client = client;
        if (client != null) {
            this.clientFullName = client.getStrFIRSTNAME() + " " + client.getStrLASTNAME();
        } else {
            TClient cl = tp.getClient();
            if (cl != null) {
                this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
            }
        }
        tpds.forEach((tpd) -> {
            this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                    + "</span><span style='display:inline-block;width: 25%;'>"
                    + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                    + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                    + ")</span><span style='display:inline-block;width: 15%;'>"
                    + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA " + "</span></b><br> "
                    + this.details;
        });
        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    private String heureAnnulation;

    // Mode de reglement memorise a la mise en attente (restaure au rappel)
    private String typeReglementAttente;

    public String getTypeReglementAttente() {
        return typeReglementAttente;
    }

    public void setTypeReglementAttente(String typeReglementAttente) {
        this.typeReglementAttente = typeReglementAttente;
    }

    public String getHeureAnnulation() {
        return heureAnnulation;
    }

    public void setHeureAnnulation(String heureAnnulation) {
        this.heureAnnulation = heureAnnulation;
    }

    public VenteDTO(TPreenregistrement tp, ClientDTO client, List<TPreenregistrementDetail> tpds) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.strREFBON = tp.getStrREFBON();
        try {
            TRemise remise = tp.getRemise();
            this.lgREMISEID = remise.getLgREMISEID();
            this.typeRemiseId = remise.getLgTYPEREMISEID().getLgTYPEREMISEID();
        } catch (Exception e) {
        }
        try {
            this.lgUSERVENDEURID = tp.getLgUSERVENDEURID().getLgUSERID();
        } catch (Exception e) {
        }
        try {
            TTypeVente typeVente = tp.getLgTYPEVENTEID();
            this.strTYPEVENTENAME = typeVente.getStrNAME();
            this.lgTYPEVENTEID = typeVente.getLgTYPEVENTEID();
        } catch (Exception e) {
        }
        try {
            this.lgNATUREVENTEID = tp.getLgNATUREVENTEID().getLgNATUREVENTEID();
        } catch (Exception e) {
        }

        this.client = client;
        if (client != null) {
            this.clientFullName = client.getStrFIRSTNAME() + " " + client.getStrLASTNAME();
        } else {
            TClient cl = tp.getClient();
            if (cl != null) {
                this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
            }
        }
        tpds.forEach((tpd) -> {
            this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                    + "</span><span style='display:inline-block;width: 25%;'>"
                    + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                    + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                    + ")</span><span style='display:inline-block;width: 15%;'>"
                    + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA " + "</span></b><br> "
                    + this.details;
        });
        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    public MagasinDTO getMagasin() {
        return magasin;
    }

    public void setMagasin(MagasinDTO magasin) {
        this.magasin = magasin;
    }

    public VenteDTO(TPreenregistrement tp, MagasinDTO magasin) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            this.remiseDepot = Integer.valueOf(tp.getLgREMISEID());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userFullName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
        } catch (Exception e) {
        }
        this.lgEMPLACEMENTID = magasin.getLgEMPLACEMENTID();
        this.magasin = magasin;
        this.lgTYPEDEPOTID = magasin.getLgTYPEDEPOTID();
        this.lgCLIENTID = magasin.getLgCLIENTID();
        this.desciptiontypedepot = magasin.getDesciptiontypedepot();
        this.strNAME = magasin.getStrNAME();
        this.gerantFullName = magasin.getGerantFullName();
        TClient c = tp.getClient();
        if (c != null) {
            this.clientFullName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
        }
        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    public VenteDTO(TPreenregistrement tp, List<TPreenregistrementDetail> tpds, MvtTransaction mt) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        try {
            this.montantPaye = mt.getMontantPaye();
        } catch (Exception e) {
        }

        TClient cl = tp.getClient();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }
        try {

            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }

        tpds.forEach((tpd) -> {
            this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                    + "</span><span style='display:inline-block;width: 25%;'>"
                    + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                    + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                    + ")</span><span style='display:inline-block;width: 15%;'>"
                    + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA " + "</span></b><br> "
                    + this.details;
        });
        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    public VenteDTO(TPreenregistrement tp, List<TPreenregistrementDetail> tpds) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        TClient cl = tp.getClient();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }
        try {

            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }

        tpds.forEach((tpd) -> {
            this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                    + "</span><span style='display:inline-block;width: 25%;'>"
                    + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                    + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                    + ")</span><span style='display:inline-block;width: 15%;'>"
                    + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA " + "</span></b><br> "
                    + this.details;
        });
        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    public VenteDTO(TPreenregistrement tp, List<TPreenregistrementDetail> tpds, boolean becancel,
            SalesStatsParams params, TPreenregistrementCompteClient tpcc) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.intPRICERESTE = 0;
        if (tpcc != null) {
            this.intPRICERESTE = tpcc.getIntPRICERESTE();
        }

        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.avoir = tp.getBISAVOIR();
        if (tp.getDtCLOTUREAVOIR() != null) {
            this.dtCLOTUREAVOIR = dateFormat.format(tp.getDtCLOTUREAVOIR()) + " "
                    + heureFormat.format(tp.getDtCLOTUREAVOIR());
        }
        this.cancel = tp.getBISCANCEL();
        this.beCancel = becancel;
        this.modification = params.isModification();
        this.modificationClientTp = params.isModificationClientTp();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        TClient cl = tp.getClient();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }

        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.lgUPDATEDBY = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();

            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        tpds.forEach(tpd -> {
            if (tpd.getIntPRICEREMISE() != null && tpd.getIntPRICEREMISE() > 0) {
                this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                        + "</span><span style='display:inline-block;width: 25%;'>"
                        + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                        + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                        + ")</span><span style='display:inline-block;width: 15%;'>"
                        + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA "
                        + "</span><span style='display:inline-block;width: 15%;'>"
                        + DateConverter.amountFormat(tpd.getIntPRICEREMISE(), '.') + " F CFA " + "</span> </b><br> "
                        + this.details;
            } else {
                this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                        + "</span><span style='display:inline-block;width: 25%;'>"
                        + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                        + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                        + ")</span><span style='display:inline-block;width: 15%;'>"
                        + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA " + "</span></b><br> "
                        + this.details;
            }

        });

        // Produits UNIQUEMENT en avoir (avec leur quantite en avoir), exposes pour
        // le centre de notifications. Utilise la quantite historisee si l'avoir
        // est cloture (int_AVOIR remis a zero).
        this.items = tpds.stream().filter(tpd -> {
            Integer a = tpd.getIntAVOIR();
            int eff = (a != null && a > 0) ? a : tpd.getIntAVOIRINITIAL();
            return eff > 0;
        }).map(VenteDetailsDTO::new).collect(Collectors.toList());

        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    private VenteReglementReportDTO buildFromEntity(VenteReglement reglement) {
        TTypeReglement tTypeReglement = reglement.getTypeReglement();
        VenteReglementReportDTO venteReglement = new VenteReglementReportDTO();
        venteReglement.setLibelle(tTypeReglement.getStrNAME());
        venteReglement.setTypeReglement(tTypeReglement.getLgTYPEREGLEMENTID());
        venteReglement.setMontant(reglement.getMontant());
        venteReglement.setMontantAttentu(reglement.getMontantAttentu());
        venteReglement.setFlagedAmount(reglement.getFlagedAmount());
        return venteReglement;
    }

    public VenteDTO(TPreenregistrement tp, MagasinDTO magasin, List<TPreenregistrementDetail> tpds) {
        this.reglements = tp.getVenteReglements().stream().map(this::buildFromEntity).collect(Collectors.toList());
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        try {
            this.remiseDepot = Integer.valueOf(tp.getLgREMISEID());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userFullName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
        } catch (Exception e) {
        }
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        this.lgEMPLACEMENTID = magasin.getLgEMPLACEMENTID();
        this.magasin = magasin;
        this.lgTYPEDEPOTID = magasin.getLgTYPEDEPOTID();
        this.lgCLIENTID = magasin.getLgCLIENTID();
        this.desciptiontypedepot = magasin.getDesciptiontypedepot();
        this.strNAME = magasin.getStrNAME();
        this.gerantFullName = magasin.getGerantFullName();
        TClient cl = tp.getClient();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }
        tpds.forEach((tpd) -> {

            this.details = "<b><span style='display:inline-block;width: 7%;'>" + tpd.getLgFAMILLEID().getIntCIP()
                    + "</span><span style='display:inline-block;width: 25%;'>"
                    + tpd.getLgFAMILLEID().getStrDESCRIPTION()
                    + "</span><span style='display:inline-block;width: 10%;'>(" + tpd.getIntQUANTITY()
                    + ")</span><span style='display:inline-block;width: 15%;'>"
                    + DateConverter.amountFormat(tpd.getIntPRICEUNITAIR(), '.') + " F CFA " + "</span></b><br> "
                    + this.details;
        });
    }

    public VenteDTO(TPreenregistrement tp, List<TiersPayantParams> tierspayants, AyantDroitDTO ayantDroit,
            ClientDTO client) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        // Rechargement d'une vente sur l'ecran de vente : date et heure de creation rappelees en bas.
        this.dateHeureCreation = util.DateCommonUtils.formatDateHeureCreation(tp.getDtCREATED());
        this.typeReglementAttente = tp.getStrTYPEREGLEMENTATTENTE();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.strREFBON = tp.getStrREFBON();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            TRemise remise = tp.getRemise();
            this.lgREMISEID = remise.getLgREMISEID();
            this.typeRemiseId = remise.getLgTYPEREMISEID().getLgTYPEREMISEID();
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userFullName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
            TUser caisse = tp.getLgUSERCAISSIERID();
            this.userCaissierName = caisse.getStrFIRSTNAME() + " " + caisse.getStrLASTNAME();
        } catch (Exception e) {
        }
        try {
            TTypeVente typeVente = tp.getLgTYPEVENTEID();
            this.strTYPEVENTENAME = typeVente.getStrNAME();
            this.lgTYPEVENTEID = typeVente.getLgTYPEVENTEID();
        } catch (Exception e) {
        }
        try {
            this.lgNATUREVENTEID = tp.getLgNATUREVENTEID().getLgNATUREVENTEID();
        } catch (Exception e) {
        }
        this.tierspayants = tierspayants;
        this.ayantDroit = ayantDroit;
        this.client = client;

        if (client != null) {
            this.clientFullName = client.getStrFIRSTNAME() + " " + client.getStrLASTNAME();
        } else {
            TClient cl = tp.getClient();
            if (cl != null) {
                this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
            }
        }

    }

    public String getLgUPDATEDBY() {
        return lgUPDATEDBY;
    }

    public void setLgUPDATEDBY(String lgUPDATEDBY) {
        this.lgUPDATEDBY = lgUPDATEDBY;
    }

    public String getDtCREATED() {
        return dtCREATED;
    }

    public void setDtCREATED(String dtCREATED) {
        this.dtCREATED = dtCREATED;
    }

    public String getHEUREVENTE() {
        return HEUREVENTE;
    }

    public void setHEUREVENTE(String HEUREVENTE) {
        this.HEUREVENTE = HEUREVENTE;
    }

    public String getUserVendeurName() {
        return userVendeurName;
    }

    public void setUserVendeurName(String userVendeurName) {
        this.userVendeurName = userVendeurName;
    }

    private Date dateOperation;

    public VenteDTO(TPreenregistrement tp, MvtTransaction mvtTransaction, List<VenteDetailsDTO> tpds, TClient tc,
            MagasinDTO dTO) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.dateOperation = tp.getDtUPDATED();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        this.items = tpds;
        TClient cl = tp.getClient();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }
        try {

            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userVendeurName = tu.getStrFIRSTNAME().substring(0, 1).toUpperCase() + " " + tu.getStrLASTNAME();
            this.userCaissierName = c.getStrFIRSTNAME().substring(0, 1).toUpperCase() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.userFullName = op.getStrFIRSTNAME().substring(0, 1).toUpperCase() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }

    }

    public Date getDateOperation() {
        return dateOperation;
    }

    public void setDateOperation(Date dateOperation) {
        this.dateOperation = dateOperation;
    }

    public String getMvdate() {
        return mvdate;
    }

    public void setMvdate(String mvdate) {
        this.mvdate = mvdate;
    }

    public VenteDTO buildAvoirs(TPreenregistrement tp, List<VenteDetailsDTO> items) {

        this.items = items;
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        TClient cl = tp.getClient();

        /* liste des avoirs : le client a prevenir ; a defaut de fiche, le nom et le numero notes sur la vente */
        if (cl != null) {
            this.clientFullName = org.apache.commons.lang3.StringUtils
                    .normalizeSpace(org.apache.commons.lang3.StringUtils.defaultString(cl.getStrFIRSTNAME()) + " "
                            + org.apache.commons.lang3.StringUtils.defaultString(cl.getStrLASTNAME()));
            this.clientNumero = numeroAvoir(
                    cl.getLgTYPECLIENTID() == null ? null : cl.getLgTYPECLIENTID().getLgTYPECLIENTID(),
                    cl.getStrTELEPHONE(), cl.getStrADRESSE(), tp.getStrPHONECUSTOME());
        } else {
            this.clientFullName = org.apache.commons.lang3.StringUtils
                    .normalizeSpace(org.apache.commons.lang3.StringUtils.defaultString(tp.getStrFIRSTNAMECUSTOMER())
                            + " " + org.apache.commons.lang3.StringUtils.defaultString(tp.getStrLASTNAMECUSTOMER()));
        }
        if (cl == null) {
            this.clientNumero = org.apache.commons.lang3.StringUtils.trimToNull(tp.getStrPHONECUSTOME());
        }

        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.lgUPDATEDBY = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();

            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        return this;

    }

    public VenteDTO buildOrdonnanciers(TPreenregistrement tp, List<VenteDetailsDTO> items) {

        this.items = items;
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        TClient cl = tp.getClient();

        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
            this.lgCLIENTID = cl.getLgCLIENTID();
            this.clientNumero = numeroClient(
                    cl.getLgTYPECLIENTID() != null ? cl.getLgTYPECLIENTID().getLgTYPECLIENTID() : null,
                    cl.getStrTELEPHONE(), cl.getStrADRESSE());
        }

        // Le medecin prescripteur. Il n'etait pas repris ici : la colonne « Medecin » de
        // l'ordonnancier restait donc vide alors que la requete ne rapporte QUE des ventes
        // rattachees a un medecin. C'est le registre reglementaire : le prescripteur en est
        // la donnee centrale, une colonne vide rendait l'ecran inutilisable.
        Medecin medecin = tp.getMedecin();
        if (medecin != null) {
            this.nom = medecin.getNom();
            this.medecinId = medecin.getId();
            this.numOrder = medecin.getNumOrdre();
            this.commentaire = medecin.getCommentaire();
        }

        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.lgUPDATEDBY = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();

            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }

        return this;

    }

    public Integer getMontantTva() {
        return montantTva;
    }

    public void setMontantTva(Integer montantTva) {
        this.montantTva = montantTva;
    }

    public VenteDTO(TPreenregistrement tp, List<VenteDetailsDTO> tpds, ClientDTO client) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.montantTva = tp.getMontantTva();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();

        this.dateOperation = tp.getDtUPDATED();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        this.items = tpds;
        this.client = client;
        try {

            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userVendeurName = tu.getStrFIRSTNAME().substring(0, 1).toUpperCase() + " " + tu.getStrLASTNAME();
            this.userCaissierName = c.getStrFIRSTNAME().substring(0, 1).toUpperCase() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.userFullName = op.getStrFIRSTNAME().substring(0, 1).toUpperCase() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }

    }

    public VenteDTO(TPreenregistrement tp, List<TPreenregistrementDetail> tpds, SalesStatsParams params,
            TPreenregistrementCompteClient tpcc) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.intPRICERESTE = 0;
        if (tpcc != null) {
            this.intPRICERESTE = tpcc.getIntPRICERESTE();
        }

        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();

        this.modification = params.isModification();
        this.modificationClientTp = params.isModificationClientTp();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        TClient cl = tp.getClient();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }

        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.lgUPDATEDBY = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();

            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }
        try {
            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        this.items = tpds.stream().map(VenteDetailsDTO::new).collect(Collectors.toList());
    }

    public int getCaution() {
        return caution;
    }

    public void setCaution(int caution) {
        this.caution = caution;
    }

    public VenteDTO(TPreenregistrement tp) {
        this.lgPREENREGISTREMENTID = tp.getLgPREENREGISTREMENTID();
        this.strREF = tp.getStrREF();
        this.strREFTICKET = tp.getStrREFTICKET();
        this.intPRICE = tp.getIntPRICE();
        this.intPRICEREMISE = tp.getIntPRICEREMISE();
        this.strTYPEVENTE = tp.getStrTYPEVENTE();
        this.intCUSTPART = tp.getIntCUSTPART();
        this.dtUPDATED = dateFormat.format(tp.getDtUPDATED());
        this.heure = heureFormat.format(tp.getDtUPDATED());
        this.dtCREATED = dateFormat.format(tp.getDtUPDATED());
        this.HEUREVENTE = heureFormat.format(tp.getDtUPDATED());
        this.strSTATUT = tp.getStrSTATUT();
        this.avoir = tp.getBISAVOIR();
        this.cancel = tp.getBISCANCEL();
        this.sansbon = tp.getBWITHOUTBON();
        this.lgTYPEVENTEID = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
        this.copy = tp.getCopy();
        this.venteLiee = tp.getLgVENTELIEEID();
        this.mvdate = DateConverter.convertDateToYYYY_MM_DD(tp.getDtUPDATED());
        TClient cl = tp.getClient();
        if (cl != null) {
            this.clientFullName = cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME();
        }
        try {

            this.dateAnnulation = dateFormat.format(tp.getDtANNULER());
            this.heureAnnulation = heureFormat.format(tp.getDtANNULER());
        } catch (Exception e) {
        }
        try {
            TUser tu = tp.getLgUSERVENDEURID();
            TUser c = tp.getLgUSERCAISSIERID();
            TUser op = tp.getLgUSERID();
            this.lgUSERVENDEURID = tu.getLgUSERID();
            this.userVendeurName = tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
            this.userCaissierName = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
            this.lgUSERCAISSIERID = c.getLgUSERID();
            this.userFullName = op.getStrFIRSTNAME() + " " + op.getStrLASTNAME();
        } catch (Exception e) {
        }

    }

}
