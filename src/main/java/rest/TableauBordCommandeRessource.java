package rest;

import bll.common.Parameter;
import dal.TUser;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ActiviteEquipesService;
import rest.service.EtatControlBonService;
import rest.service.SuggestionReserveService;
import rest.service.TableauBordService;
import rest.service.dto.ActiviteAnalysesDTO;
import rest.service.dto.ActiviteFiltreDTO;
import rest.service.impl.PrivilegesEnBase;
import rest.service.impl.SousSeuilADeciderService;

/**
 * Plan du 11/12, point 1 : TABLEAU DE BORD DU CHARGE DE COMMANDE (sous-menu de GESTION DES COMMANDES). Il reprend le
 * tableau de bord de l'accueil du pharmacien (memes tuiles « Achats du jour » et « Ruptures », meme carte « Alertes »,
 * memes tops du jour, routes v1/tableau-bord/...) ; ses cartes propres sont lues ici, en reutilisant les services
 * existants :
 * <ul>
 * <li>achats du jour par utilisateur (memes BL que la tuile « Achats du jour ») ;</li>
 * <li>temps et delai de saisie des BL (service du menu « Analyse des équipes », memes chiffres) ;</li>
 * <li>produits retires de la suggestion et sous le seuil (liste « sous seuil, à décider » de la suggestion) ;</li>
 * <li>controle des suggestions de reserve et de rayon : a faire et faits (liste des suggestions de reserve) ;</li>
 * <li>BL du jour a controler (etat de controle des achats) ;</li>
 * <li>achats par grossiste du mois ou de la quinzaine.</li>
 * </ul>
 * Toutes les routes demandent le droit du menu (P_CEC_TDB_COMMANDE). Cache d'une minute, « Actualiser » passe
 * {@code frais=1}.
 */
@Path("v1/tableau-bord-commande")
@Produces(MediaType.APPLICATION_JSON)
public class TableauBordCommandeRessource {

    private static final Logger LOG = Logger.getLogger(TableauBordCommandeRessource.class.getName());

    /** Droit du menu (migrations V8.5.4 et V8.5.6). */
    public static final String P_CEC_TDB_COMMANDE = "P_CEC_TDB_COMMANDE";

    private static final long COURT = 60_000L;
    private static final Map<String, Object[]> CACHE = new ConcurrentHashMap<>();
    /** Lignes montrees par une carte (le total est toujours complet). */
    static final int LIGNES = 10;

    @EJB
    private TableauBordService tableauBord;
    @EJB
    private ActiviteEquipesService activite;
    @EJB
    private SousSeuilADeciderService sousSeuil;
    @EJB
    private SuggestionReserveService suggestionsReserve;
    @EJB
    private EtatControlBonService controleBl;
    @EJB
    private PrivilegesEnBase privilegesEnBase;
    @Context
    private HttpServletRequest requete;

    private Response refus() {
        return Droits.refus(requete, "Commandes en cours : tableau de bord du chargé de commande", P_CEC_TDB_COMMANDE);
    }

    private TUser utilisateur() {
        return Droits.utilisateur(requete);
    }

    private static LocalDate jour(String valeur) {
        try {
            return valeur == null || valeur.isBlank() ? LocalDate.now() : LocalDate.parse(valeur.trim());
        } catch (RuntimeException e) {
            return LocalDate.now();
        }
    }

    private String emplacement() {
        return utilisateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    /** Corps JSON tire du cache (une minute), ou lu puis garde s'il n'est pas en echec. */
    private static Response cache(String cle, boolean frais, Supplier<JSONObject> lecture) {
        long maintenant = System.currentTimeMillis();
        Object[] e = CACHE.get(cle);
        if (!frais && e != null && (long) e[0] > maintenant) {
            return Response.ok((String) e[1]).build();
        }
        JSONObject o;
        try {
            o = lecture.get();
        } catch (RuntimeException ex) {
            LOG.log(Level.SEVERE, "tableau de bord du charge de commande : " + cle, ex);
            o = new JSONObject().put("erreur", true);
        }
        boolean echec = o.optBoolean("erreur", false);
        String corps = o.put("success", !echec).toString();
        if (!echec) {
            CACHE.put(cle, new Object[] { maintenant + COURT, corps });
        }
        return Response.ok(corps).build();
    }

    /** Achats du jour (BL clotures) par utilisateur : nombre de BL, HT et TTC ; memes BL que la tuile de l'accueil. */
    @GET
    @Path("achats-utilisateurs")
    public Response achatsUtilisateurs(@QueryParam("date") String date,
            @DefaultValue("saisie") @QueryParam("achats") String achats,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        LocalDate j = jour(date);
        boolean bl = "bl".equalsIgnoreCase(achats);
        return cache("achats|" + j + "|" + bl, frais == 1, () -> tableauBord.achatsParUtilisateur(j, bl));
    }

    /**
     * Debut de la periode des achats par grossiste : 1er du mois, ou 1er / 16 du mois pour la quinzaine (celle qui
     * contient le jour). Fonction pure (test de coherence).
     */
    static LocalDate debutPeriode(LocalDate jour, String periode) {
        if ("quinzaine".equalsIgnoreCase(periode)) {
            return jour.withDayOfMonth(jour.getDayOfMonth() <= 15 ? 1 : 16);
        }
        return jour.withDayOfMonth(1);
    }

    /** Achats par grossiste (HT, nombre de BL) du mois ou de la quinzaine en cours, jusqu'au jour demande. */
    @GET
    @Path("grossistes")
    public Response grossistes(@QueryParam("date") String date,
            @DefaultValue("mois") @QueryParam("periode") String periode,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        LocalDate j = jour(date);
        String p = "quinzaine".equalsIgnoreCase(periode) ? "quinzaine" : "mois";
        LocalDate debut = debutPeriode(j, p);
        return cache("grossistes|" + j + "|" + p, frais == 1,
                () -> tableauBord.grossistesPeriode(debut, j).put("periode", p));
    }

    /**
     * Temps et delai de saisie des BL : memes calculs que le menu « Analyse des équipes » (onglet Analyses, cadres «
     * Saisie des BL par grossiste » et « Délai de saisie des BL »), sur la periode demandee (le jour par defaut).
     */
    @GET
    @Path("saisie-bl")
    public Response saisieBl(@QueryParam("debut") String debut, @QueryParam("fin") String fin,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        ActiviteFiltreDTO f = ActiviteEquipesRessource.filtre(debut, fin, null, null, null);
        if (f == null) {
            return Response.ok(new JSONObject().put("success", false).put("msg", "Date invalide").toString()).build();
        }
        return cache("saisie-bl|" + f.getDebut() + "|" + f.getFin(), frais == 1, () -> saisieBl(activite.analyses(f))
                .put("debut", f.getDebut().toString()).put("fin", f.getFin().toString()));
    }

    /** Extrait des analyses les seuls chiffres des BL (aucune donnee de vente ni de caisse ne sort d'ici). */
    static JSONObject saisieBl(ActiviteAnalysesDTO d) {
        JSONArray grossistes = new JSONArray();
        long bl = 0, secondes = 0;
        for (ActiviteAnalysesDTO.Grossiste g : d.getGrossistes()) {
            grossistes.put(new JSONObject().put("nom", g.getNom()).put("bl", g.getBl())
                    .put("lignesParBl", g.getLignesParBl()).put("secondesParLigne", g.getSecondesParLigne()));
        }
        for (ActiviteAnalysesDTO.Jour j : d.getJours()) {
            bl += j.getBl();
            secondes += j.getSaisieBl();
        }
        JSONArray retard = new JSONArray();
        for (ActiviteAnalysesDTO.Tranche t : d.getRetardBl()) {
            JSONArray parGrossiste = new JSONArray();
            if (t.getGrossistes() != null) {
                for (ActiviteAnalysesDTO.RetardGrossiste g : t.getGrossistes()) {
                    parGrossiste.put(new JSONObject().put("nom", g.getNom()).put("bl", g.getBl()).put("delaiMoyen",
                            g.getDelaiMoyen()));
                }
            }
            retard.put(new JSONObject().put("code", t.getCode()).put("libelle", t.getLibelle())
                    .put("nombre", t.getNombre()).put("grossistes", parGrossiste));
        }
        ActiviteAnalysesDTO.Resume res = d.getResume();
        return new JSONObject().put("grossistes", grossistes).put("bl", bl).put("secondesSaisie", secondes)
                .put("retardBl", retard)
                .put("delaiMoyenBl",
                        res == null || res.getDelaiMoyenBl() == null ? JSONObject.NULL : res.getDelaiMoyenBl())
                .put("blMesures", res == null ? 0 : res.getBlMesures());
    }

    /** Produits sous le seuil retires de la suggestion (et non ramenes), les plus vendus d'abord. */
    @GET
    @Path("sous-seuil")
    public Response sousSeuil(@DefaultValue("0") @QueryParam("frais") int frais) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        String e = emplacement();
        return cache("sous-seuil|" + e, frais == 1, () -> sousSeuil.retiresDeLaSuggestion(e, LIGNES));
    }

    /**
     * Controle des suggestions de reserve et de rayon (« Contrôler » de la liste des suggestions) : a faire = traitees
     * et non controlees ; faits = controlees. Memes regles et meme emplacement que la liste ; reserve au droit de voir
     * les suggestions de reserve, comme la carte « Alertes ».
     */
    @GET
    @Path("controle-suggestions")
    public Response controleSuggestions(@DefaultValue("0") @QueryParam("frais") int frais) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        if (!privilegesEnBase.voitSuggestionsReserve(requete)) {
            return Response.ok(new JSONObject().put("success", true).put("masque", true).toString()).build();
        }
        TUser u = utilisateur();
        return cache("controle-suggestions|" + emplacement(), frais == 1, () -> {
            JSONObject o = new JSONObject();
            for (String categorie : new String[] { "RESERVE", "RAYON" }) {
                long aFaire = suggestionsReserve
                        .lister(u, null, categorie, null, null, null, null, null, null, "N", null, 0, 1)
                        .optLong("total");
                long faits = suggestionsReserve
                        .lister(u, null, categorie, null, null, null, null, null, null, "O", null, 0, 1)
                        .optLong("total");
                o.put(categorie.toLowerCase(), new JSONObject().put("aFaire", aFaire).put("faits", faits));
            }
            return o;
        });
    }

    /**
     * BL saisis le jour demande et pas encore controles (etat de controle des achats, filtre « Non contrôlé », date
     * d'entree) : nombre et premiers BL.
     */
    @GET
    @Path("bl-a-controler")
    public Response blAControler(@QueryParam("date") String date, @DefaultValue("0") @QueryParam("frais") int frais) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        String j = jour(date).toString();
        boolean tous = Utils.hasAuthorityByName(Utils.getconnectedUserPrivileges(requete),
                Parameter.ACTION_RETURN_FULL_BL);
        return cache("bl-a-controler|" + j + "|" + tous, frais == 1, () -> {
            JSONObject l = controleBl.list(tous, null, j, j, null, 0, LIGNES, "ENTREE", "NON_CONTROLE", null, null,
                    false);
            JSONArray data = new JSONArray();
            JSONArray brut = l.optJSONArray("data");
            for (int i = 0; brut != null && i < brut.length(); i++) {
                JSONObject b = brut.getJSONObject(i);
                data.put(new JSONObject().put("id", b.optString("lgBONLIVRAISONID"))
                        .put("reference", b.optString("strREFLIVRAISON"))
                        .put("grossiste", b.optString("fournisseurLibelle")).put("saisiPar", b.optString("userName"))
                        .put("montant", b.optLong("intHTTC")).put("statut", b.optString("checked")));
            }
            return new JSONObject().put("total", l.optLong("total")).put("data", data).put("date", j);
        });
    }
}
