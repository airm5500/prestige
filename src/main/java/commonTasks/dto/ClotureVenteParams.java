/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package commonTasks.dto;

import dal.TUser;
import java.io.Serializable;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 *
 * @author Kobena
 */
public class ClotureVenteParams implements Serializable {

    private String typeRegleId, compteClientId, remiseId, userVendeurId, commentaire, clientId, ayantDroitId;
    String banque = "", lieux = "";
    String nom = "";
    Integer montantRecu = 0, montantRemis = 0, totalRecap = 0, montantPaye, partTP = 0, marge = 0;
    private TUser userId;
    private String venteId;
    /** Reglement des differes : restes vus a l'ecran, {"id": reste} (controle de fraicheur, retours du 09/10). */
    private String restesAttendus;

    public String getRestesAttendus() {
        return restesAttendus;
    }

    public void setRestesAttendus(String restesAttendus) {
        this.restesAttendus = restesAttendus;
    }

    private boolean sansBon;
    /**
     * Demande du 14/11 : passage d'une vente assurance ou carnet au comptant, confirme dans le bouton. Le client, ses
     * tiers-payants et tout ce qui en depend sont retires de la vente ; les produits restent.
     */
    private boolean viderAssurance;

    public boolean isViderAssurance() {
        return viderAssurance;
    }

    public void setViderAssurance(boolean viderAssurance) {
        this.viderAssurance = viderAssurance;
    }

    private String typeVenteId, natureVenteId;
    private TiersPayantParams compteTp, compteTpNouveau;
    private List<TiersPayantParams> tierspayants = new ArrayList<>();
    private MontantAPaye data;
    private Set<VenteReglementDTO> reglements = new HashSet<>();

    public Set<VenteReglementDTO> getReglements() {
        return reglements;
    }

    public ClotureVenteParams setReglements(Set<VenteReglementDTO> reglements) {
        this.reglements = reglements;
        return this;
    }

    public MontantAPaye getData() {
        return data;
    }

    public void setData(MontantAPaye data) {
        this.data = data;
    }

    public TUser getUserId() {
        return userId;
    }

    public TiersPayantParams getCompteTp() {
        return compteTp;
    }

    public void setCompteTp(TiersPayantParams compteTp) {
        this.compteTp = compteTp;
    }

    public TiersPayantParams getCompteTpNouveau() {
        return compteTpNouveau;
    }

    public void setCompteTpNouveau(TiersPayantParams compteTpNouveau) {
        this.compteTpNouveau = compteTpNouveau;
    }

    public List<TiersPayantParams> getTierspayants() {
        return tierspayants;
    }

    public void setTierspayants(List<TiersPayantParams> tierspayants) {
        this.tierspayants = tierspayants;
    }

    public Integer getPartTP() {
        return partTP;
    }

    public Integer getMarge() {
        return marge;
    }

    public void setMarge(Integer marge) {
        this.marge = marge;
    }

    public void setPartTP(Integer partTP) {
        this.partTP = partTP;
    }

    public String getTypeVenteId() {
        return typeVenteId;
    }

    public void setTypeVenteId(String typeVenteId) {
        this.typeVenteId = typeVenteId;
    }

    public String getNatureVenteId() {
        return natureVenteId;
    }

    public void setNatureVenteId(String natureVenteId) {
        this.natureVenteId = natureVenteId;
    }

    public void setUserId(TUser userId) {
        this.userId = userId;
    }

    public Integer getMontantPaye() {
        return montantPaye;
    }

    public void setMontantPaye(Integer montantPaye) {
        this.montantPaye = montantPaye;
    }

    public String getVenteId() {
        return venteId;
    }

    public void setVenteId(String venteId) {
        this.venteId = venteId;
    }

    public boolean isSansBon() {
        return sansBon;
    }

    public void setSansBon(boolean sansBon) {
        this.sansBon = sansBon;
    }

    public String getTypeRegleId() {
        return typeRegleId;
    }

    public void setTypeRegleId(String typeRegleId) {
        this.typeRegleId = typeRegleId;
    }

    public String getCompteClientId() {
        return compteClientId;
    }

    public void setCompteClientId(String compteClientId) {
        this.compteClientId = compteClientId;
    }

    public String getRemiseId() {
        return remiseId;
    }

    public void setRemiseId(String remiseId) {
        this.remiseId = remiseId;
    }

    public String getUserVendeurId() {
        return userVendeurId;
    }

    public void setUserVendeurId(String userVendeurId) {
        this.userVendeurId = userVendeurId;
    }

    public String getCommentaire() {
        return commentaire;
    }

    public void setCommentaire(String commentaire) {
        this.commentaire = commentaire;
    }

    public String getClientId() {
        return clientId;
    }

    public void setClientId(String clientId) {
        this.clientId = clientId;
    }

    public String getAyantDroitId() {
        return ayantDroitId;
    }

    public void setAyantDroitId(String ayantDroitId) {
        this.ayantDroitId = ayantDroitId;
    }

    public String getBanque() {
        return banque;
    }

    public void setBanque(String banque) {
        this.banque = banque;
    }

    public String getLieux() {
        return lieux;
    }

    public void setLieux(String lieux) {
        this.lieux = lieux;
    }

    public String getNom() {
        return nom;
    }

    public void setNom(String nom) {
        this.nom = nom;
    }

    public Integer getMontantRecu() {
        return montantRecu;
    }

    public void setMontantRecu(Integer montantRecu) {
        this.montantRecu = montantRecu;
    }

    public Integer getMontantRemis() {
        return montantRemis;
    }

    public void setMontantRemis(Integer montantRemis) {
        this.montantRemis = montantRemis;
    }

    public Integer getTotalRecap() {
        return totalRecap;
    }

    public void setTotalRecap(Integer totalRecap) {
        this.totalRecap = totalRecap;
    }

    @Override
    public String toString() {
        return "ClotureVenteParams {" + "typeRegleId=" + typeRegleId + ", compteClientId=" + compteClientId
                + ", remiseId=" + remiseId + ", userVendeurId=" + userVendeurId + ", commentaire=" + commentaire
                + ", clientId=" + clientId + ", ayantDroitId=" + ayantDroitId + ", banque=" + banque + ", lieux="
                + lieux + ", nom=" + nom + ", montantRecu=" + montantRecu + ", montantRemis=" + montantRemis
                + ", totalRecap=" + totalRecap + ", montantPaye=" + montantPaye + ", partTP=" + partTP + ", userId="
                + userId + ", venteId=" + venteId + ", sansBon=" + sansBon + ", typeVenteId=" + typeVenteId
                + ", natureVenteId=" + natureVenteId + '}';
    }

    /*
     * Ticket monnaie (lot 3) : monnaie reellement remise au client. Absent : la cloture fait exactement ce qu'elle
     * faisait (application mobile, vente ordinaire). Present : le reste de la monnaie due devient un ticket. Retour du
     * 03/12 : au-dela du plafond, le responsable approuve par son badge (contenu lu) et son code PIN si le parametre le
     * demande, ou par son identifiant et son code PIN ; ni l'un ni l'autre n'entre dans toString ni dans un journal. Le
     * poste est pose par le serveur (SalesRessource), jamais lu du poste.
     */
    private Integer monnaieRemiseEffective;
    private String approbateurBadge;
    private String approbateurPin;
    private String posteAccord;

    public Integer getMonnaieRemiseEffective() {
        return monnaieRemiseEffective;
    }

    public void setMonnaieRemiseEffective(Integer monnaieRemiseEffective) {
        this.monnaieRemiseEffective = monnaieRemiseEffective;
    }

    public String getApprobateurBadge() {
        return approbateurBadge;
    }

    public void setApprobateurBadge(String approbateurBadge) {
        this.approbateurBadge = approbateurBadge;
    }

    public String getApprobateurPin() {
        return approbateurPin;
    }

    public void setApprobateurPin(String approbateurPin) {
        this.approbateurPin = approbateurPin;
    }

    public String getPosteAccord() {
        return posteAccord;
    }

    public void setPosteAccord(String posteAccord) {
        this.posteAccord = posteAccord;
    }

    /*
     * Ticket monnaie (lot 6) : numeros des tickets du client utilises en reglement, dans l'ordre ou ils sont debites ;
     * le montant est celui de la ligne de reglement « Ticket monnaie » (mode 21). Absent : rien ne change.
     */
    private java.util.List<String> ticketsMonnaie;

    public java.util.List<String> getTicketsMonnaie() {
        return ticketsMonnaie;
    }

    public void setTicketsMonnaie(java.util.List<String> ticketsMonnaie) {
        this.ticketsMonnaie = ticketsMonnaie;
    }

    /*
     * Trace de l'envoi (support du 09/12, moaye) : identifiant tire par l'ecran a chaque envoi, numero d'envoi pour la
     * vente et declencheur (evenement et chaine d'appels de l'ecran). Lus par util.TraceCloture pour dire d'ou vient
     * une seconde demande de cloture. Rien de nominatif.
     */
    private String essaiCloture;
    private Integer envoiCloture;
    private String declencheurCloture;

    public String getEssaiCloture() {
        return essaiCloture;
    }

    public void setEssaiCloture(String essaiCloture) {
        this.essaiCloture = essaiCloture;
    }

    public Integer getEnvoiCloture() {
        return envoiCloture;
    }

    public void setEnvoiCloture(Integer envoiCloture) {
        this.envoiCloture = envoiCloture;
    }

    public String getDeclencheurCloture() {
        return declencheurCloture;
    }

    public void setDeclencheurCloture(String declencheurCloture) {
        this.declencheurCloture = declencheurCloture;
    }

    /* retours du 13/10 (point 11) : « Conseil » (facultatif) */
    private String userConseilId;

    public String getUserConseilId() {
        return userConseilId;
    }

    public void setUserConseilId(String userConseilId) {
        this.userConseilId = userConseilId;
    }
}
