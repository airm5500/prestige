package rest.service.impl;

import dal.TGrossiste;
import dal.TOrder;
import dal.TUser;
import fileupload.CreationBlEnMasse;
import fileupload.DecoupageBl;
import fileupload.LignesCommandeImport;
import fileupload.NumeroBlImport;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import toolkits.utils.jdom;
import util.Constant;

/**
 * Demande du 01/12 (lot B) : import de BL en masse, une commande par numero de BL du fichier.
 * <ul>
 * <li>{@link #analyser} n'ecrit rien : une ligne par BL (lignes, unites, montant HT, produits non reconnus, etat)
 * ;</li>
 * <li>{@link #creer} cree les BL coches, chacun dans sa transaction ({@link #creerCommande}) : un BL en echec est
 * annule en entier et n'empeche pas les suivants ;</li>
 * <li>relance sans doublon : un numero deja porte par une commande en cours du grossiste (« Déjà importé ») ou par un
 * bon de livraison non annule du grossiste (« Déjà saisi ») n'est pas reimporte ; la comparaison ne tient pas compte du
 * separateur (BKE-765220 = BKE/765220).</li>
 * </ul>
 * Les lignes sont creees par {@link LignesCommandeImport}, comme a l'import d'une commande (UG, produit repete, trace,
 * correspondances validees). Aucun bon de livraison, aucun mouvement de stock ni de caisse.
 */
@Stateless
public class ImportBlMasseService {

    private static final Logger LOG = Logger.getLogger(ImportBlMasseService.class.getName());
    public static final String PRIVILEGE = "P_IMPORT_BL_MASSE";
    public static final String LIBELLE_DROIT = "Import de BL en masse";
    public static final String A_IMPORTER = "A_IMPORTER";
    public static final String DEJA_IMPORTE = "DEJA_IMPORTE";
    public static final String DEJA_SAISI = "DEJA_SAISI";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Resource
    private SessionContext contexte;

    /**
     * Demande du 23/12 : decoupage avec un modele regle dans le menu Grossiste ; modele supprime : fichier refuse. La
     * creation porte sur le reglage analyse : modifie depuis un autre poste, il faut analyser de nouveau.
     */
    public DecoupageBl.Resultat decouperPerso(byte[] contenu, String modele, String grossisteId, String version) {
        try {
            String reglage = fileupload.ModelesEnregistres.reglage(em, modele, grossisteId);
            if (!fileupload.ModelesEnregistres.version(reglage).equals(version)) {
                return DecoupageBl.refuse(
                        "Le modèle de fichier a été modifié depuis l'analyse : cliquez « Analyser » de nouveau.");
            }
            return fileupload.ModeleFichier.de(reglage).decouper(contenu);
        } catch (IllegalArgumentException e) {
            return DecoupageBl.refuse(e.getMessage());
        }
    }

    /** Empreinte du reglage actuel ; vide si le modele n'existe plus. */
    public String versionPerso(String modele, String grossisteId) {
        try {
            return fileupload.ModelesEnregistres
                    .version(fileupload.ModelesEnregistres.reglage(em, modele, grossisteId));
        } catch (IllegalArgumentException e) {
            return "";
        }
    }

    /** Analyse du fichier : n'ecrit rien. */
    public JSONObject analyser(DecoupageBl.Resultat fichier, String modele, String grossisteId) {
        JSONObject json = new JSONObject().put("modele", modele).put("grossisteId", grossisteId);
        String refus = refusGrossiste(grossisteId);
        if (refus != null) {
            return json.put("success", false).put("msg", refus);
        }
        if (!fichier.estValide()) {
            return refusFichier(json, fichier);
        }
        List<String> numeros = new ArrayList<>();
        fichier.getBls().forEach(b -> numeros.add(b.getNumero()));
        Map<String, JSONObject> etats = etats(grossisteId, numeros);
        LignesCommandeImport lignes = new LignesCommandeImport(em);
        Map<String, Boolean> reconnus = new HashMap<>();
        JSONArray bls = new JSONArray();
        long unites = 0;
        long montant = 0;
        /* plan du 17/12, point 7 : ligne de frais d'expedition du grossiste, ni produit ni ligne a reconcilier */
        fileupload.FraisExpedition reglage = fileupload.FraisExpedition.du(em, grossisteId);
        for (DecoupageBl.Bl bl : fichier.getBls()) {
            int nonReconnus = 0;
            long frais = 0;
            for (DecoupageBl.Ligne l : bl.getLignes()) {
                if (reglage.estFrais(l.getCode())) {
                    frais += l.getMontantHt();
                    continue;
                }
                String code0 = l.getCode() == null ? "" : l.getCode().trim();
                /* contre-verification de Codex : l'analyse retient les codes alternatifs comme la creation */
                String code = NumeroBlImport.COPHARMED.equals(modele) ? lignes.codeReconnu(grossisteId, code0,
                        fileupload.CodesAlternatifs.lire(l.getColonnes().get(5), code0)) : code0;
                if (!reconnus.computeIfAbsent(code, c -> lignes.estReconnu(grossisteId, c))) {
                    nonReconnus++;
                } else if (NumeroBlImport.UBIPHARM.equals(modele) && lignes.enConflit(grossisteId, code,
                        fileupload.CodesContradictoires.autresCodes(l.getColonnes(),
                                fileupload.CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                                fileupload.CodesContradictoires.NB_COLONNES_LABOREX, code0))) {
                    /*
                     * contre-verification Codex du 16/12 (point 4) : ligne aux codes contradictoires, hors commande a
                     * la creation (a verifier) ; comptee ligne par ligne, ses autres codes pouvant changer
                     */
                    nonReconnus++;
                }
            }
            JSONObject etat = etats.get(bl.getNumero());
            bls.put(new JSONObject().put("numero", bl.getNumero()).put("lignes", bl.getNbLignes())
                    .put("unites", bl.getUnites()).put("montantHt", bl.getMontantHt()).put("nonReconnus", nonReconnus)
                    .put("etat", etat.getString("etat")).put("libelleEtat", etat.getString("libelle"))
                    .put("detailEtat", etat.optString("detail", "")).put("fraisExpedition", frais));
            unites += bl.getUnites();
            montant += bl.getMontantHt();
        }
        return json.put("success", true).put("bls", bls).put("nbBl", fichier.getBls().size())
                .put("nbLignes", fichier.getNbLignes()).put("unites", unites).put("montantHt", montant);
    }

    /**
     * Creation des BL coches, chacun dans sa transaction. Puis, pour chaque commande creee avec des produits non
     * reconnus, le fichier de reconciliation (meme forme que l'import d'une commande).
     */
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject creer(DecoupageBl.Resultat fichier, String modele, String grossisteId, List<String> coches,
            TUser user) {
        String refus = refusGrossiste(grossisteId);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        if (!fichier.estValide()) {
            return refusFichier(new JSONObject(), fichier);
        }
        ImportBlMasseService moi = contexte.getBusinessObject(ImportBlMasseService.class);
        Map<String, JSONArray> nonReconnus = new HashMap<>();
        JSONObject bilan = CreationBlEnMasse.creer(fichier, coches, bl -> {
            JSONObject r = moi.creerCommande(bl, modele, grossisteId, user);
            JSONArray nr = (JSONArray) r.remove("nonReconnusDetail");
            if (nr != null && nr.length() > 0) {
                nonReconnus.put(r.getString("orderId"), nr);
            }
            return r;
        });
        for (Object o : bilan.getJSONArray("bilan")) {
            JSONObject r = (JSONObject) o;
            JSONArray nr = nonReconnus.get(r.optString("orderId"));
            if (nr != null) {
                ecrireReconciliation(r.getString("orderId"), grossisteId, r.optInt("lignesReconnues"),
                        r.optInt("lignes"), nr);
            }
        }
        LOG.log(Level.INFO, "import de BL en masse : {0} importe(s), {1} ignore(s), {2} en echec, par {3}",
                new Object[] { bilan.getInt("importes"), bilan.getInt("ignores"), bilan.getInt("echecs"),
                        user == null ? "?" : user.getStrLOGIN() });
        return bilan;
    }

    /** Une commande pour un BL, dans sa propre transaction. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject creerCommande(DecoupageBl.Bl bl, String modele, String grossisteId, TUser user) {
        /*
         * une creation a la fois : l'etat du numero de BL est relu apres l'attente (un BL deja saisi par un autre poste
         * entre-temps est ignore ; un BL deja importe reste importable, regle du 01/12). Retour de Codex du 09/12 : le
         * verrou exclusif du grossiste, pris avant le compteur de commandes, formait un cycle avec toute creation chez
         * ce grossiste (compteur, puis controle de cle etrangere sur le grossiste) : MariaDB annulait l'une des deux.
         * Le compteur est donc pris en premier, comme partout ; c'est lui qui serialise desormais les imports.
         */
        util.CompteurCommande.verrouiller(em);
        JSONObject etat = etats(grossisteId, List.of(bl.getNumero())).get(bl.getNumero());
        /*
         * demande du 01/12 : un numero deja porte par une commande en cours s'importe encore (simple information) ;
         * seul un bon de livraison non annule du grossiste bloque. L'unicite se controle a la creation du BL.
         */
        if (!fileupload.RegleNumeroBl.importable(etat.getString("etat"))) {
            return new JSONObject().put("resultat", CreationBlEnMasse.IGNORE).put("raison", etat.getString("libelle")
                    + (etat.optString("detail").isEmpty() ? "" : " (" + etat.getString("detail") + ")"));
        }
        TGrossiste grossiste = em.find(TGrossiste.class, grossisteId);
        LignesCommandeImport lignes = new LignesCommandeImport(em);
        TOrder order = lignes.createOrder(grossiste, user);
        order.setStrRefBlImport(bl.getNumero());
        /*
         * la commande est ecrite avec son numero AVANT toute ligne : les lectures de l'import ne vident plus la session
         * (FlushModeType.COMMIT), et Hibernate ecrit les insertions avant les mises a jour ; sans ce vidage, les
         * premieres lignes seraient inserees alors que la commande n'a pas encore son numero de BL.
         */
        em.flush();
        String orderId = order.getLgORDERID();
        String refCommande = order.getStrREFORDER();
        int reconnues = 0;
        int count = 0;
        JSONArray nonReconnus = new JSONArray();
        /* plan du 03/12, point 4 : code TVA de meme valeur que le taux du fichier, pour la creation du produit */
        java.util.Map<Integer, String> tableTva = fileupload.TvaImport.table(em);
        /* plan du 17/12, point 7 : la ligne de frais d'expedition n'est pas une ligne de la commande */
        fileupload.FraisExpedition frais = fileupload.FraisExpedition.du(em, grossisteId);
        for (DecoupageBl.Ligne l : bl.getLignes()) {
            if (frais.prendre(l.getCode(), l.getQuantite(), l.getPrixAchat())) {
                continue;
            }
            /* plan du 15/12, point 6 : codes alternatifs Copharmed (colonne F) si le CIP n'est pas reconnu */
            String code = NumeroBlImport.COPHARMED.equals(modele) ? lignes.codeReconnu(order, l.getCode(),
                    fileupload.CodesAlternatifs.lire(l.getColonnes().get(5), l.getCode())) : l.getCode();
            /* demande du 16/12 : fichier Laborex, autres codes du produit (colonnes M a Q) */
            List<String> autres = NumeroBlImport.UBIPHARM.equals(modele)
                    ? fileupload.CodesContradictoires.autresCodes(l.getColonnes(),
                            fileupload.CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                            fileupload.CodesContradictoires.NB_COLONNES_LABOREX, l.getCode())
                    : java.util.Collections.emptyList();
            lignes.taux(l.getTaux(), l.getQuantite(), l.getPrixAchat());
            int ok = lignes.createOrderDetailViaCsv(order, code, l.getQuantite(), l.getPrixAchat(), l.getPrixVente(),
                    l.getUg(), l.getLot(), l.getPeremption(), l.getDesignation(), l.getCode(), autres);
            reconnues += ok;
            if (ok == 0) {
                JSONObject nr = nonReconnu(modele, l);
                if (lignes.aVerifier() != null) {
                    nr.put("aVerifier", lignes.aVerifier());
                }
                /* demande du 16/12 (suivi, point 2) : trace d'import de la ligne, pour une association sure */
                if (fileupload.LignesCommandeImport.derniereTrace() != null) {
                    nr.put("traceId", fileupload.LignesCommandeImport.derniereTrace());
                }
                String codeTva = fileupload.TvaImport.codeTvaId(l.getTaux(), tableTva);
                nr.put("codeTvaId", codeTva == null ? JSONObject.NULL : codeTva);
                nonReconnus.put(nr);
            }
            if ((count % 20) == 0) {
                em.flush();
                em.clear();
            }
            count++;
        }
        em.flush();
        if (NumeroBlImport.DPCI.equals(modele)) {
            /* retours du 07/12, point 3 : un produit inconnu ne sort qu'une fois, ses UG sur sa ligne payee */
            nonReconnus = fileupload.FusionUgReconciliation.dpci(nonReconnus);
        }
        /* lot C : HT et TVA du BL lus dans le fichier, pour la creation des BL en lot */
        fileupload.MontantsBl.enregistrer(em, orderId, bl.getMontants());
        fileupload.FraisExpedition.enregistrer(em, orderId, frais);
        return new JSONObject().put("resultat", CreationBlEnMasse.IMPORTE).put("orderId", orderId)
                .put("fraisExpedition", frais.getMontant()).put("refCommande", refCommande)
                .put("lignes", bl.getNbLignes()).put("lignesReconnues", reconnues)
                .put("nonReconnus", nonReconnus.length()).put("nonReconnusDetail", nonReconnus);
    }

    /**
     * Etat de chaque numero chez ce grossiste ({@link fileupload.RegleNumeroBl}), par priorite :
     * <ul>
     * <li>DEJA_SAISI : un bon de livraison non annule porte le MEME numero (casse et espaces de bord ignores) :
     * bloquant ;</li>
     * <li>DEJA_IMPORTE : une commande non close et non supprimee porte le meme numero : information, le numero
     * s'importe encore, decoche d'office ;</li>
     * <li>SEMBLABLE_SAISI (demande du 01/12) : un BL non annule porte un numero semblable (R7-123 pour R7123,
     * BKE/765220 pour BKE-765220) : information, importable, decoche d'office ;</li>
     * <li>A_IMPORTER.</li>
     * </ul>
     */
    Map<String, JSONObject> etats(String grossisteId, Collection<String> numeros) {
        Map<String, JSONObject> etats = new HashMap<>();
        Map<String, List<String>> parCle = new HashMap<>();
        for (String n : numeros) {
            etats.put(n, new JSONObject().put("etat", A_IMPORTER).put("libelle", "À importer"));
            String cle = NumeroBlImport.cle(n);
            if (cle != null) {
                parCle.computeIfAbsent(cle, k -> new ArrayList<>()).add(n);
            }
        }
        if (parCle.isEmpty()) {
            return etats;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> commandes = em.createNativeQuery("SELECT str_REF_BL_IMPORT, str_REF_ORDER FROM t_order"
                + " WHERE lg_GROSSISTE_ID = ?1 AND str_REF_BL_IMPORT IS NOT NULL AND str_STATUT NOT IN (?2, ?3)")
                .setParameter(1, grossisteId).setParameter(2, Constant.STATUT_IS_CLOSED)
                .setParameter(3, Constant.STATUT_DELETE).getResultList();
        Map<String, List<String>> enCours = new HashMap<>();
        for (Object[] c : commandes) {
            for (String n : parCle.getOrDefault(NumeroBlImport.cle((String) c[0]), List.of())) {
                if (fileupload.RegleNumeroBl.memeNumero(n, (String) c[0])) {
                    enCours.computeIfAbsent(n, k -> new ArrayList<>()).add((String) c[1]);
                }
            }
        }
        /* BL non annules du grossiste de meme cle (memes numeros et numeros semblables) */
        StringBuilder in = new StringBuilder();
        List<String> cles = new ArrayList<>();
        for (String cle : parCle.keySet()) {
            in.append(in.length() == 0 ? "" : ", ").append('?').append(cles.size() + 2);
            cles.add(cle.replaceFirst("^0+", ""));
        }
        javax.persistence.Query q = em.createNativeQuery("SELECT b.str_REF_LIVRAISON FROM t_bon_livraison b"
                + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE o.lg_GROSSISTE_ID = ?1"
                + " AND b.str_STATUT <> '" + Constant.STATUT_DELETE + "'"
                + " AND TRIM(LEADING '0' FROM REGEXP_REPLACE(UPPER(b.str_REF_LIVRAISON), '[^A-Z0-9]', ''))" + " IN ("
                + in + ")").setParameter(1, grossisteId);
        for (int i = 0; i < cles.size(); i++) {
            q.setParameter(i + 2, cles.get(i));
        }
        Map<String, String> memeBl = new HashMap<>();
        Map<String, List<String>> semblables = new HashMap<>();
        for (Object o : q.getResultList()) {
            String bl = (String) o;
            for (String n : parCle.getOrDefault(NumeroBlImport.cle(bl), List.of())) {
                if (fileupload.RegleNumeroBl.memeNumero(n, bl)) {
                    memeBl.putIfAbsent(n, bl);
                } else {
                    semblables.computeIfAbsent(n, k -> new ArrayList<>()).add(bl);
                }
            }
        }
        for (String n : numeros) {
            List<String> refs = new ArrayList<>(enCours.getOrDefault(n, List.of()));
            List<String> sem = new ArrayList<>(semblables.getOrDefault(n, List.of()));
            java.util.Collections.sort(refs);
            java.util.Collections.sort(sem);
            String etat = fileupload.RegleNumeroBl.etatImport(memeBl.containsKey(n), !refs.isEmpty(), !sem.isEmpty());
            if (DEJA_SAISI.equals(etat)) {
                etats.put(n, new JSONObject().put("etat", DEJA_SAISI).put("libelle", "Déjà saisi").put("detail",
                        "bon de livraison " + memeBl.get(n)));
            } else if (DEJA_IMPORTE.equals(etat)) {
                etats.put(n, new JSONObject().put("etat", DEJA_IMPORTE)
                        .put("libelle", fileupload.RegleNumeroBl.libelle(DEJA_IMPORTE, refs))
                        .put("detail", "commande" + (refs.size() > 1 ? "s " : " ") + String.join(", ", refs)
                                + (sem.isEmpty() ? "" : " ; numéro semblable déjà saisi : " + String.join(", ", sem))));
            } else if (fileupload.RegleNumeroBl.SEMBLABLE_SAISI.equals(etat)) {
                etats.put(n,
                        new JSONObject().put("etat", etat).put("libelle", fileupload.RegleNumeroBl.libelle(etat, sem))
                                .put("detail", "bon de livraison " + String.join(", ", sem)));
            }
        }
        return etats;
    }

    private String refusGrossiste(String grossisteId) {
        TGrossiste g = grossisteId == null || grossisteId.isBlank() ? null : em.find(TGrossiste.class, grossisteId);
        if (g == null || !Constant.STATUT_ENABLE.equals(g.getStrSTATUT())) {
            return "Choisissez le grossiste du fichier.";
        }
        return null;
    }

    private static JSONObject refusFichier(JSONObject json, DecoupageBl.Resultat fichier) {
        JSONArray erreurs = new JSONArray();
        fichier.getErreurs().forEach(
                e -> erreurs.put(new JSONObject().put("ligne", e.getNumeroLigne()).put("msg", e.getMessage())));
        return json.put("success", false).put("erreurs", erreurs).put("nbErreurs", fichier.getNbErreurs()).put("msg",
                "Fichier refusé : " + fichier.getNbErreurs()
                        + (fichier.getNbErreurs() > 1 ? " lignes en erreur" : " ligne en erreur")
                        + ". Rien n'a été importé.");
    }

    /** Ligne non reconnue, sous la forme du panneau de reconciliation (memes champs que l'import d'une commande). */
    static JSONObject nonReconnu(String modele, DecoupageBl.Ligne l) {
        List<String> c = l.getColonnes();
        JSONObject o = new JSONObject().put("cip", l.getCode() == null ? "" : l.getCode().trim())
                .put("libelle", l.getDesignation() == null ? "" : l.getDesignation()).put("prixAchat", l.getPrixAchat())
                .put("prixUn", l.getPrixVente()).put("ug", l.getUg());
        if (NumeroBlImport.DPCI.equals(modele)) {
            /*
             * retours du 07/12, point 3 : « Qte liv. » = boites payees ; les UG restent dans « ug » (avant : comptees
             * dans les deux, et la reconciliation les ajoutait a la commande comme payees ET comme gratuites)
             */
            o.put("cmde", entier(c, 7)).put("cmdeL", l.getQuantite()).put("tva", tva(l)).put("facture", "").put("ligne",
                    entier(c, 0));
            /*
             * contre-verification du 07/12 : classement sur les prix DECIMAUX du fichier (colonnes D et E) ; les prix
             * de la liste sont tronques (0.5 devient 0) et une ligne payee a 0.5 passait pour une ligne d'UG
             */
            o.put(fileupload.FusionUgReconciliation.MARQUEUR_UG,
                    fileupload.CumulLigneImport.estLigneUgDpci(decimal(c, 3), decimal(c, 4)));
        } else if (NumeroBlImport.COPHARMED.equals(modele)) {
            /* plan du 15/12, point 6 : I quantite demandee, B numero de facture, C numero de ligne */
            o.put("cmde", entier(c, 8)).put("cmdeL", l.getQuantite()).put("tva", tva(l))
                    .put("facture", c.size() > 1 ? c.get(1) : "").put("ligne", entier(c, 2));
        } else {
            o.put("cmde", entier(c, 5)).put("cmdeL", l.getQuantite()).put("tva", tva(l))
                    .put("facture", c.size() > 1 ? c.get(1) : "").put("ligne", entier(c, 2));
            /* plan du 27/12, point 5 : CIP et EAN 13 proposes a la creation du produit */
            fileupload.CodesProduit codes = fileupload.CodesProduit.de(l.getCode(),
                    fileupload.CodesContradictoires.autresCodes(c,
                            fileupload.CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                            fileupload.CodesContradictoires.NB_COLONNES_LABOREX, l.getCode()));
            o.put("cipProduit", codes.getCip()).put("eanProduit", codes.getEan());
        }
        return o;
    }

    /** Plan du 03/12, point 4 : taux du fichier tel que lu ; null (et non plus 0) s'il est illisible. */
    /** Valeur decimale de la colonne {@code i}, 0 si absente ou illisible (ligne deja controlee au decoupage). */
    private static double decimal(List<String> c, int i) {
        try {
            return c.size() > i ? Double.parseDouble(c.get(i).trim()) : 0d;
        } catch (RuntimeException e) {
            return 0d;
        }
    }

    private static Object tva(DecoupageBl.Ligne l) {
        Double t = fileupload.TvaImport.taux(l.getTaux());
        return t == null ? JSONObject.NULL : t;
    }

    private static int entier(List<String> c, int i) {
        try {
            return Integer.parseInt(c.get(i).trim());
        } catch (RuntimeException e) {
            return 0;
        }
    }

    /**
     * Meme fichier que l'import d'une commande (recon_&lt;commande&gt;.json) : la reconciliation peut etre rouverte.
     */
    private static void ecrireReconciliation(String orderId, String grossisteId, int nbReconnus, int nbTotal,
            JSONArray nonReconnus) {
        try {
            jdom.InitRessource();
            JSONObject o = new JSONObject().put("orderId", orderId).put("grossisteId", grossisteId)
                    .put("nbReconnus", nbReconnus).put("nbTotal", nbTotal).put("csvFile", "")
                    .put("nonReconnus", nonReconnus);
            Files.write(Paths.get(jdom.path_commande + "recon_" + orderId + ".json"),
                    o.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "import de BL en masse : fichier de reconciliation non ecrit", e);
        }
    }
}
