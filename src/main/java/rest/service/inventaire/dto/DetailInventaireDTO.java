
package rest.service.inventaire.dto;

import java.util.Date;

/**
 *
 * @author koben
 */
public class DetailInventaireDTO {

    private final Long id;
    private final String produitName;
    private final String produitCip;

    private final int produitPrixAchat;
    private final int produitPrixUni;
    private final int quantiteInitiale;
    private final int quantiteSaisie;

    private final Date dtUpdated;

    private final boolean boolInventaire;

    /* demandes serveur (50) : auteur de la derniere saisie, complete apres lecture (InventaireServiceImpl) */
    private String auteurId;
    private String auteurLogin;
    private String auteurNom;

    public DetailInventaireDTO(Long id, String produitName, String produitCip, int produitPrixAchat, int produitPrixUni,
            int quantiteInitiale, int quantiteSaisie, Date dtUpdated, boolean boolInventaire) {
        this.id = id;
        this.produitName = produitName;
        this.produitCip = produitCip;

        this.produitPrixAchat = produitPrixAchat;
        this.produitPrixUni = produitPrixUni;
        this.quantiteInitiale = quantiteInitiale;
        this.quantiteSaisie = quantiteSaisie;
        this.dtUpdated = dtUpdated;
        this.boolInventaire = boolInventaire;
    }

    public DetailInventaireDTO(Long id, String produitName, String produitCip, int produitPrixAchat, int produitPrixUni,
            int quantiteInitiale, int quantiteSaisie, boolean boolInventaire) {
        this.id = id;
        this.produitName = produitName;
        this.produitCip = produitCip;

        this.produitPrixAchat = produitPrixAchat;
        this.produitPrixUni = produitPrixUni;
        this.quantiteInitiale = quantiteInitiale;
        this.quantiteSaisie = quantiteSaisie;
        this.dtUpdated = null;
        this.boolInventaire = boolInventaire;
    }

    public DetailInventaireDTO(Long id, String produitName, String produitCip, int produitPrixAchat, int produitPrixUni,
            int quantiteInitiale, int quantiteSaisie, boolean boolInventaire, Date dtUpdated) {

        this.id = id;
        this.produitName = produitName;
        this.produitCip = produitCip;
        this.produitPrixAchat = produitPrixAchat;
        this.produitPrixUni = produitPrixUni;
        this.quantiteInitiale = quantiteInitiale;
        this.quantiteSaisie = quantiteSaisie;
        this.boolInventaire = boolInventaire;
        this.dtUpdated = dtUpdated;
    }

    /**
     * Demande 85 (Prestige Inventaire V3 5.3.0) : commentaire de la ligne (t_inventaire_famille.str_COMMENTAIRE), lu
     * dans la meme requete que la ligne par les sept routes ws/inventaires/details*.
     */
    public DetailInventaireDTO(Long id, String produitName, String produitCip, int produitPrixAchat, int produitPrixUni,
            int quantiteInitiale, int quantiteSaisie, boolean boolInventaire, Date dtUpdated, String commentaire) {
        this(id, produitName, produitCip, produitPrixAchat, produitPrixUni, quantiteInitiale, quantiteSaisie,
                boolInventaire, dtUpdated);
        this.commentaire = commentaire;
    }

    /* demande 85 : commentaire enregistre (deja normalise par CommentairesInventaire.normaliser), jamais masque */
    private String commentaire;

    /**
     * Demande 85 : rendu sous la cle str_COMMENTAIRE, comme v1/inventaire/detail ; "" sans commentaire, jamais null,
     * quels que soient les droits de la session (masquer() ne le touche pas).
     */
    @javax.json.bind.annotation.JsonbProperty("str_COMMENTAIRE")
    @com.fasterxml.jackson.annotation.JsonProperty("str_COMMENTAIRE")
    public String getCommentaire() {
        return commentaire == null ? "" : commentaire;
    }

    public boolean isBoolInventaire() {
        return boolInventaire;
    }

    public Long getId() {
        return id;
    }

    public String getProduitName() {
        return produitName;
    }

    public String getProduitCip() {
        return produitCip;
    }

    public int getProduitPrixAchat() {
        return produitPrixAchat;
    }

    public int getProduitPrixUni() {
        return produitPrixUni;
    }

    /** Stock theorique ; null (absent de la reponse) sans le droit de le voir (demande 75 B). */
    public Integer getQuantiteInitiale() {
        return stockMasque ? null : quantiteInitiale;
    }

    /** Quantite deja comptee ; null (absente de la reponse) sans le droit de la voir (demande 75 B). */
    public Integer getQuantiteSaisie() {
        return compteMasque ? null : quantiteSaisie;
    }

    /*
     * demande 75 B : masquage decide par le serveur selon les droits de la session (P_INVENTAIRE_VOIR_STOCK_THEORIQUE,
     * P_INVENTAIRE_VOIR_DEJA_COMPTE) ; une valeur nulle n'est pas ecrite dans le JSON
     */
    private boolean stockMasque;
    private boolean compteMasque;

    public DetailInventaireDTO masquer(boolean stockTheorique, boolean dejaCompte) {
        this.stockMasque = stockTheorique;
        this.compteMasque = dejaCompte;
        return this;
    }

    public Date getdtUpdated() {
        return dtUpdated;
    }

    public String getAuteurId() {
        return auteurId;
    }

    public String getAuteurLogin() {
        return auteurLogin;
    }

    public String getAuteurNom() {
        return auteurNom;
    }

    public void setAuteur(String id, String login, String nom) {
        this.auteurId = id;
        this.auteurLogin = login;
        this.auteurNom = nom;
    }
}
