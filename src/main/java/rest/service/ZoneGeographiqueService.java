package rest.service;

import dal.TUser;
import javax.ejb.Local;
import org.json.JSONObject;

/**
 * Gestion des emplacements (zones geographiques) en REST, en remplacement des JSP
 * webservices/configmanagement/zonegeographique (memes formats JSON {total, results}, memes regles de visibilite et
 * memes controles metier que l'existant : unicite du code par officine, statut enable par defaut).
 */
@Local
public interface ZoneGeographiqueService {

    /**
     * Liste paginee des emplacements visibles par l'utilisateur connecte (recherche code/libelle). actifs=true : statut
     * enable (comportement historique) ; false : les desactives (reserve aux administrateurs).
     */
    JSONObject list(TUser user, String search, boolean actifs, int start, int limit);

    /** Creation d'un emplacement (code unique par officine, statut enable, prise en compte comptage par defaut). */
    JSONObject create(TUser user, String code, String libelle);

    /** Modification du code et du libelle (unicite du code preservee). */
    JSONObject update(TUser user, String zoneId, String code, String libelle);

    /** Prise en compte ou non de l'emplacement dans le comptage (colonne bool_ACCOUNT, regle historique). */
    JSONObject updateCount(String zoneId, boolean boolAccount);

    /**
     * Desactivation (actif=false) ou reactivation (actif=true) d'un emplacement. L'emplacement par defaut (code
     * 'Default') est protege. Remplace la suppression definitive cote ecran.
     */
    JSONObject toggleStatus(TUser user, String zoneId, boolean actif);

    /** Desactivation ou reactivation EN MASSE d'une liste d'identifiants. Renvoie le nombre traite. */
    JSONObject toggleStatusMasse(TUser user, String zoneIds, boolean actif);

    /**
     * Produits d'un emplacement (retours du 12/09, point 3 : remplace ws_productbyzone.jsp). Recherche par CIP ou
     * designation « commence par », pagination ; { data : [ { lg_FAMILLE_ID, int_CIP, str_NAME, int_PRICE, int_NUMBER,
     * str_DESCRIPTION, isChecked } ], total }.
     */
    org.json.JSONObject produitsDeLaZone(dal.TUser user, String zoneId, String recherche, int start, int limit);

    /**
     * Basculement de produits vers un emplacement (remplace ws_update.jsp). Mode « ALL » : tous les produits de la zone
     * d'origine repondant a la recherche, moins les decoches ; sinon les identifiants envoyes. Un produit sans ligne
     * dans t_famille_zonegeo la recoit (c'etait la cause des « transaction n'a pas abouti »). Repond { status : 1,
     * message } ou { status : 0, message }.
     */
    org.json.JSONObject basculer(dal.TUser user, String zoneDestinationId, String zoneOrigineId, String mode,
            java.util.List<String> produits, java.util.List<String> decoches, String recherche);

    /**
     * Demande du 12/12 (ferke) : produits actifs d'un emplacement pour l'export CSV / Excel, une ligne par produit
     * (memes produits que la fenetre « Gestion des articles de l'emplacement ») : identifiant, CIP, designation, code
     * et libelle de l'emplacement, stock rayon, stock reserve, prix de vente. Lignes triees par designation.
     */
    java.util.List<Object[]> produitsPourExport(TUser user, String zoneId);
}
