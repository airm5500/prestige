package filter;

import dal.TUser;
import java.io.IOException;
import java.time.Instant;
import java.util.Set;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.container.ContainerRequestContext;
import javax.ws.rs.container.ContainerRequestFilter;
import javax.ws.rs.container.ContainerResponseContext;
import javax.ws.rs.container.ContainerResponseFilter;
import javax.ws.rs.core.Response;
import javax.ws.rs.ext.Provider;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.PrivilegeService;
import rest.service.SessionHelperService;
import rest.service.UserService;
import rest.service.dto.SessionHelperData;
import util.Constant;

/**
 *
 * @author koben
 */
@Provider
public class AuthenticationFilter implements ContainerRequestFilter, ContainerResponseFilter {

    /*
     * Chemins ouverts SANS connexion. Audit du 12/10 (constat C2) : les routes de gestion (chiffre d'affaires, TVA,
     * factures, credits, inventaires, valorisation...) etaient ouvertes ici pour une liaison exterieure qu'aucun
     * logiciel n'utilise : les ecrans les appellent connectes. Elles exigent maintenant une session comme le reste.
     */
    private static final Set<String> SKIP_PATHS = Set.of(
            // rappel du fournisseur SMS : authentifie par son secret, voir la ressource
            "v1/sms/dr-callback",
            // Webhooks WhatsApp (plan d'octobre, 4.2) : appeles par Meta / le service compagnon, sans session ; chaque
            // appel est authentifie par signature HMAC ou jeton partage - voir rest.WhatsAppRessource.
            "v1/whatsapp/webhook", "v1/whatsapp/webhook-web",
            // B3 (Prestige Mobile) : notifications des agregateurs de paiement, sans session ; chaque appel est
            // authentifie par la signature du fournisseur configure PUIS le statut relu aupres de son API (404 tant
            // qu'aucun fournisseur n'est configure) - voir rest.PaiementsMobileRessource. « retour » : page de
            // remerciement sans donnee.
            "v1/paiements-mobile/notification/cinetpay", "v1/paiements-mobile/notification/wave",
            "v1/paiements-mobile/notification/simulateur", "v1/paiements-mobile/retour",
            // connexion, deconnexion, nom de l'officine, nom et version de l'application (page de connexion)
            "v1/user/auth", "v1/user/logout", "v1/officine", "v1/app/info",
            // Demande du 16/10 : connexion par le QR code du badge RH (meme limite d'essais que le mot de passe) - voir
            // rest.AccountResource#authBadge.
            "v1/user/auth-badge",
            // Demande du 10/12 : changement du mot de passe provisoire avant l'ouverture de la session (verifie le
            // mot de passe provisoire, meme limite d'essais) - voir rest.AccountResource#changerMotDePasseProvisoire.
            "v1/user/auth-changer-mot-de-passe",
            // Lecture de la licence par les applications mobiles AVANT connexion (ecran de lancement : l'application
            // est-elle activee pour cette officine ?). Lecture seule, cle masquee sans session - voir
            // rest.LicenceRessource. L'enregistrement (v1/licence/save) reste derriere la connexion.
            "v1/licence/find",
            // Outil externe Prestige Veille : sans session, authentifie par le jeton partage SUPPORT_VEILLE_JETON
            // (vide = ferme) - voir rest.RumRessource.
            "v1/support/veille",
            // Demande du 19/12 : le serveur lit le rapport du jour d'une caisse a Payara propre, sans session ; chaque
            // appel est signe (HMAC de la route et de l'heure, cle partagee SUPPORT_RAPPORT_JETON, vide = ferme) - voir
            // rest.RapportCaisseRessource.
            "v1/support/rapport-caisse/periode", "v1/support/rapport-caisse/jour",
            // Espace produit de l'ecran de connexion : consultation libre assumee par l'officine.
            // La ressource ne sert que CIP, designation, emplacement, prix de vente et stocks,
            // 50 lignes au plus - voir rest.EspaceProduitRessource.
            "v1/espace-produit/recherche",
            // Courbe des ventes mensuelles (quantites seules) d'un produit de l'espace produit
            "v1/espace-produit/ventes-mensuelles",
            // Liste des DCI ayant des produits (nom de molecule et nombre de produits, rien d'autre) :
            // le selecteur de l'espace produit, demande du 21/09
            "v1/espace-produit/dci",
            // Plan du 08/12, point 2 : laboratoires ou gammes de l'espace produit (nom et nombre de produits, rien
            // d'autre, comme la liste des DCI)
            "v1/espace-produit/groupes",
            // Page publique des avis clients : jeton du QR code verifie a chaque appel, saisies controlees, envois
            // limites - voir rest.AvisPublicRessource et filter.PortPublicAvisFilter
            "v1/avis-public/contexte", "v1/avis-public/envoyer",
            // QR de pointage mobile sur la page de connexion (demande du 16/10) : postes de l'officine seulement
            // (adresse locale verifiee par le service), code et delai seulement - voir rest.PointageAffichageRessource
            "v1/pointage-affichage",
            // Plan du 29/11, point 11 : pointage par badge depuis le meme bouton (postes de l'officine seulement,
            // badge actif et secret du QR verifies, essais limites) - voir rest.PointageAffichageRessource
            "v1/pointage-affichage/badge",
            // Demande mobile 56 : nom de l'appareil retrouve par son empreinte avant la connexion (premier lancement
            // apres une reinstallation). Lecture seule, debit limite, empreinte de 64 caracteres hexadecimaux ;
            // l'enregistrement (PUT) exige la session - voir rest.AppareilRessource.
            "v1/appareil/nom",
            // Cahier du 24/11 : bandeau de la page de connexion quand l'heure du serveur est fausse ou en
            // régularisation. Rend la date du serveur et l'état seulement - voir rest.HorlogeRessource#etatPublic.
            "v1/horloge/public");

    private static final String CHEMIN_MOBILE = "v1/mobile/";
    private static final String CONNEXION_MOBILE = "v1/mobile/connexion";
    /** Demande mobile 57 : bornes de pointage, sans session, chaque appel signe (voir BornePointageService). */
    private static final String CHEMIN_BORNE = "v1/borne-pointage/";
    public static final String ATTRIBUT_BORNE = "PRESTIGE_BORNE";
    @EJB
    private rest.service.impl.BornePointageService bornes;

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private rest.service.MobileService mobileService;

    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private rest.service.securite.SecuriteAccesService securiteAcces;
    @EJB
    private UserService userService;
    @EJB
    private PrivilegeService privilegeService;

    @Override
    public void filter(ContainerRequestContext requestContext) throws IOException {
        // Remise a zero du contexte de la requete : les threads HTTP sont reutilises,
        // on ne doit jamais heriter de l'utilisateur d'une requete precedente.
        sessionHelperService.setCurrentUser(null);
        sessionHelperService.setData(null);
        /* retours du 10/10 : poste, adresse et application de la requete, pour le fichier journal */
        util.ContexteRequete.poser(servletRequest);
        String path = requestContext.getUriInfo().getPath();
        /*
         * Demande mobile 57 : une borne de pointage n'a pas de session ; son appel est signe et verifie ici. Ses
         * en-tetes ne valent que sur ses routes : toute autre route qui les porte recoit 401.
         */
        if (path.startsWith(CHEMIN_BORNE)) {
            borne(requestContext);
            return;
        }
        if (requestContext.getHeaderString("X-Borne") != null) {
            refuserBorne(requestContext, 401, "BORNE", "Route non accessible à une borne de pointage.", 0);
            return;
        }
        /*
         * L13 : les nouveaux chemins des telephones exigent le jeton signe, et rien d'autre (ni session, ni
         * X-User-Info). Les chemins mobiles existants ne passent pas ici : leur fonctionnement est inchange.
         */
        if (path.startsWith(CHEMIN_MOBILE)) {
            if (!CONNEXION_MOBILE.equals(path)) {
                String a = requestContext.getHeaderString("Authorization");
                TUser u = a != null && a.startsWith("Bearer ")
                        ? mobileService.authentifier(a.substring(7).trim(), servletRequest.getRemoteAddr()) : null;
                if (u == null) {
                    requestContext.abortWith(Response.status(Response.Status.UNAUTHORIZED)
                            .type(javax.ws.rs.core.MediaType.APPLICATION_JSON)
                            .entity(new JSONObject().put("success", false).put("expire", true)
                                    .put("message", "Session du téléphone expirée : reconnectez-vous.").toString())
                            .build());
                    return;
                }
                sessionHelperService.setCurrentUser(u);
            }
            return;
        }
        TUser currentUser;
        String userS = requestContext.getHeaderString("X-User-Info");
        String token = requestContext.getHeaderString("X-Token-Exp");
        String client = requestContext.getHeaderString("X-client");

        String userId = null;
        /*
         * Audit du 12/10 (constat C1) : ces en-tetes declarent l'utilisateur sans aucune preuve. Ils ne valent
         * connexion que si l'officine les a explicitement reactives (KEY_ENTETES_X_USER_INFO = 1).
         */
        if (StringUtils.isNotEmpty(userS) && securiteAcces.entetesUtilisateurAcceptes()) {
            try {
                userId = new JSONObject(userS).optString("id", null);
            } catch (org.json.JSONException e) {
                userId = null;
            }
        }
        if (StringUtils.isNotEmpty(userId) && StringUtils.isNotEmpty(token) && StringUtils.isNotEmpty(client)
                && dansLAvenir(token)) {
            currentUser = userService.findById(userId);

            sessionHelperService.setCurrentUser(currentUser);
            Set<String> lstTPrivilege = privilegeService.getPrivilegeByNames(
                    Set.of(Constant.P_BT_UPDATE_PRICE_EDIT, Constant.SHOW_VENTE, Constant.P_SHOW_ALL_ACTIVITY), userId);

            boolean canUpdatePrice = lstTPrivilege.contains(Constant.P_BT_UPDATE_PRICE_EDIT);

            boolean asAuthorityVente = lstTPrivilege.contains(Constant.SHOW_VENTE);
            boolean allActivitis = lstTPrivilege.contains(Constant.P_SHOW_ALL_ACTIVITY);

            SessionHelperData data = new SessionHelperData(canUpdatePrice, asAuthorityVente, allActivitis);
            sessionHelperService.setData(data);

        } else {
            // getSession(false) : un appel sans session (routes publiques, poste deconnecte) n'en cree plus une ;
            // les sessions n'etant liberees qu'a expiration, chaque appel anonyme en laissait une en memoire (13/10).
            HttpSession session = servletRequest.getSession(false);
            currentUser = session != null ? (TUser) session.getAttribute(Constant.AIRTIME_USER) : null;

            if (currentUser != null) {
                sessionHelperService.setCurrentUser(currentUser);

                SessionHelperData data = new SessionHelperData(getBooleanAttribute(session, Constant.UPDATE_PRICE),
                        getBooleanAttribute(session, Constant.SHOW_VENTE),
                        getBooleanAttribute(session, Constant.P_SHOW_ALL_ACTIVITY));
                sessionHelperService.setData(data);
            }
        }
        if (!shouldSkipPath(path) && currentUser == null) {
            requestContext.abortWith(
                    Response.status(Response.Status.UNAUTHORIZED).entity(Constant.DECONNECTED_MESSAGE).build());

        }

    }

    /**
     * Fin de requete : libere le contexte utilisateur pose en ThreadLocal par le filtre d'entree. Les threads HTTP
     * etant reutilises, ce nettoyage evite qu'une valeur survive a la requete (et le signalement "failed to remove
     * ThreadLocal" de Payara a l'arret/redeploiement de l'application).
     */
    @Override
    public void filter(ContainerRequestContext requestContext, ContainerResponseContext responseContext)
            throws IOException {
        sessionHelperService.setCurrentUser(null);
        sessionHelperService.setData(null);
        util.ContexteRequete.effacer();
    }

    /**
     * Verifie l'appel d'une borne : le corps est lu (octets bruts, multipart compris) pour son empreinte SHA-256, puis
     * rendu intact a la route.
     */
    private void borne(ContainerRequestContext rc) throws IOException {
        byte[] corps;
        try (java.io.InputStream in = rc.getEntityStream()) {
            corps = in == null ? new byte[0] : in.readAllBytes();
        }
        rc.setEntityStream(new java.io.ByteArrayInputStream(corps));
        String chemin = servletRequest.getRequestURI()
                + (servletRequest.getQueryString() != null ? "?" + servletRequest.getQueryString() : "");
        rest.service.impl.BornePointageService.Verdict v = bornes.authentifier(rc.getMethod(), chemin,
                rc.getHeaderString("X-Borne"), rc.getHeaderString("X-Borne-Date"),
                rc.getHeaderString("X-Borne-Empreinte"), rc.getHeaderString("X-Borne-Signature"), corps,
                servletRequest.getRemoteAddr());
        if (v.borne == null) {
            refuserBorne(rc, v.statut, v.code, v.message, v.attente);
            return;
        }
        servletRequest.setAttribute(ATTRIBUT_BORNE, v.borne);
        servletRequest.setAttribute(ATTRIBUT_BORNE + "_CORPS", corps);
    }

    private static void refuserBorne(ContainerRequestContext rc, int statut, String code, String message,
            long attente) {
        Response.ResponseBuilder r = Response.status(statut).type(javax.ws.rs.core.MediaType.APPLICATION_JSON)
                .entity(new JSONObject().put("success", false).put("code", code).put("message", message).toString());
        if (attente > 0) {
            r.header("Retry-After", attente);
        }
        rc.abortWith(r.build());
    }

    private static boolean dansLAvenir(String date) {
        try {
            return Instant.parse(date).isAfter(Instant.now());
        } catch (java.time.format.DateTimeParseException e) {
            return false;
        }
    }

    private boolean shouldSkipPath(String path) {
        return SKIP_PATHS.contains(path);
    }

    private boolean getBooleanAttribute(HttpSession session, String attributeName) {
        Object attr = session.getAttribute(attributeName);
        if (attr instanceof Boolean) {
            return (Boolean) attr;
        }
        return false;
    }

}
