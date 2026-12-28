/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package fileupload;

import dal.OrderDetailLot;
import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TFamilleGrossiste_;
import dal.TFamille_;
import dal.TGrossiste;
import dal.TOrder;
import dal.TOrderDetail;
import dal.TParameters;
import dal.TUser;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.inject.Inject;
import javax.json.Json;
import javax.json.JsonArrayBuilder;
import javax.json.JsonBuilderFactory;
import javax.json.JsonObjectBuilder;
import javax.persistence.EntityManager;
import javax.persistence.NoResultException;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.servlet.ServletContext;
import javax.servlet.ServletException;
import javax.servlet.annotation.MultipartConfig;
import javax.servlet.annotation.WebServlet;
import javax.servlet.http.HttpServlet;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.servlet.http.HttpSession;
import javax.servlet.http.Part;
import javax.transaction.UserTransaction;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVPrinter;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.lang.RandomStringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import toolkits.utils.jdom;
import rest.service.correspondance.TraceImportGrossiste;
import util.Constant;
import util.DateConverter;
import util.DateUtil;

/**
 *
 * @author KKOFFI
 */
@WebServlet(name = "FileFormaManager", urlPatterns = { "/commande" })
@MultipartConfig(fileSizeThreshold = 5242880, maxFileSize = 20971520L, maxRequestSize = 41943040L)
public class FileFormaManager extends HttpServlet {

    private static final Logger LOG = Logger.getLogger(FileFormaManager.class.getName());
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Inject
    private UserTransaction userTransaction;
    /**
     * Imports simultanes du 09/12 : la liste des produits non reconnus etait un champ de la servlet, unique pour tous
     * les postes. Un import lance pendant un autre la remplacait : le premier perdait une partie de ses inconnus, le
     * second recevait ceux du premier (et gardait une commande vide). Une liste par requete, portee par le fil.
     */
    private final ThreadLocal<List<OrderItem>> itemsDeLaRequete = new ThreadLocal<>();

    private List<OrderItem> items() {
        List<OrderItem> l = itemsDeLaRequete.get();
        if (l == null) {
            l = new ArrayList<>();
            itemsDeLaRequete.set(l);
        }
        return l;
    }

    private enum Format {
        LABOREX, COPHARMED, TEDIS, DPCI, CIP_QTE, CIP_QTE_CIP_QTER_PA, TEDIS_2
    }

    protected void processRequest(HttpServletRequest request, HttpServletResponse response)
            throws ServletException, IOException {
        response.setContentType("application/json;charset=UTF-8");

        // Relecture des produits non reconnus deja persistes pour une commande donnee
        if ("reconciliation".equals(request.getParameter("action"))) {
            handleReconciliationRead(request, response);
            return;
        }
        // Mise a jour du fichier persiste (retrait des lignes deja traitees)
        if ("reconciliation-save".equals(request.getParameter("action"))) {
            handleReconciliationSave(request, response);
            return;
        }

        String lgGROSSISTEID = "";

        if (request.getParameter("lg_GROSSISTE_ID") != null) {
            lgGROSSISTEID = request.getParameter("lg_GROSSISTE_ID");
        }

        String modeBL = request.getParameter("modeBL");
        itemsDeLaRequete.set(new ArrayList<>());

        JsonBuilderFactory factory = Json.createBuilderFactory(null);
        JsonObjectBuilder json = factory.createObjectBuilder();
        Part part = request.getPart("fichier");
        String fileName = part.getSubmittedFileName();
        if (("TEDIS".equals(modeBL) || "TEDIS_2".equals(modeBL)) && AvoirTedis.estAvoir(fileName)) {
            itemsDeLaRequete.remove();
            try (PrintWriter out = response.getWriter()) {
                out.println(json.add("success", false).add("msg", AvoirTedis.MESSAGE).add("statut", 0).build());
            }
            return;
        }
        if (ModelesEnregistres.estPerso(modeBL)) {
            /* demande du 23/12 : modele regle dans le menu Grossiste ; un fichier refuse ne cree rien */
            importPerso(request, response, part, modeBL, lgGROSSISTEID);
            return;
        }
        String extension = fileName.substring(fileName.indexOf(".") + 1, fileName.length());
        HttpSession session = request.getSession();
        TUser user = (TUser) session.getAttribute(Constant.AIRTIME_USER);

        JSONObject responseJson = new JSONObject();
        try (PrintWriter out = response.getWriter()) {
            switch (extension) {
            case "csv":
                responseJson = bulkInsertFormatCSV(part, lgGROSSISTEID, Format.valueOf(modeBL), user);
                break;

            case "txt":
                responseJson = bulkInsertTxt(part, lgGROSSISTEID, user);
                break;
            default:

                break;
            }
            repondreImport(request, out, json, responseJson, fileName, Format.valueOf(modeBL), lgGROSSISTEID);
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, null, ex);

        } finally {
            itemsDeLaRequete.remove();
        }
    }

    /** Demande du 23/12 : import d'une commande avec un modele regle par l'utilisateur ({@link ModeleFichier}). */
    private void importPerso(HttpServletRequest request, HttpServletResponse response, Part part, String modeBL,
            String grossisteId) throws IOException {
        JsonObjectBuilder json = Json.createObjectBuilder();
        try (PrintWriter out = response.getWriter()) {
            String refus;
            boolean creee = false;
            try {
                ModeleFichier modele = null;
                refus = null;
                try {
                    modele = ModelesEnregistres.charger(em, modeBL, grossisteId);
                } catch (IllegalArgumentException e) {
                    refus = e.getMessage();
                }
                ModeleFichier.Lecture lecture = modele == null ? null
                        : modele.lire(part.getInputStream().readAllBytes());
                if (lecture != null && lecture.getNbErreurs() > 0) {
                    refus = lecture.refus();
                }
                if (refus == null) {
                    TUser user = (TUser) request.getSession().getAttribute(Constant.AIRTIME_USER);
                    JSONObject resultat = bulkInsertPerso(modele, lecture, grossisteId, user);
                    creee = !resultat.optString("orderId", "").isEmpty();
                    String nom = part.getSubmittedFileName();
                    repondreImport(request, out, json, resultat, nom.indexOf('.') < 0 ? nom + "." : nom, Format.LABOREX,
                            grossisteId);
                    return;
                }
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "import avec un modele regle", e);
                refus = creee
                        ? "La commande est créée, mais la liste des produits non reconnus n'a pas pu être préparée : vérifiez la commande."
                        : "L'import a échoué : aucune commande n'a été créée.";
            }
            /* le message cite des valeurs du fichier : texte, jamais du HTML */
            refus = refus.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
            out.println(Json.createObjectBuilder().add("success", false).add("msg", refus).add("statut", 0).build());
        } finally {
            itemsDeLaRequete.remove();
        }
    }

    private JSONObject bulkInsertPerso(ModeleFichier modele, ModeleFichier.Lecture lecture, String grossisteId,
            TUser user) throws Exception {
        JSONObject json = new JSONObject();
        int reconnues = 0;
        int count = 0;
        try {
            TGrossiste grossiste = em.find(TGrossiste.class, grossisteId);
            userTransaction.begin();
            TOrder order = createOrder(grossiste, user);
            json.put("orderId", order.getLgORDERID());
            NumeroBlImport.NumerosDuFichier numerosBl = new NumeroBlImport.NumerosDuFichier();
            FraisExpedition frais = FraisExpedition.du(em, grossisteId);
            for (DecoupageBl.Ligne l : lecture.getLignes()) {
                numerosBl.ajouter(lecture.getNumeros().get(count), l, modele.avecPrixAchat());
                count++;
                if (modele.avecPrixAchat() && frais.prendre(l.getCode(), l.getQuantite(), l.getPrixAchat())) {
                    continue;
                }
                LignesCommandeImport lignes = lignes().taux(l.getTaux(), l.getQuantite(),
                        modele.avecPrixAchat() ? l.getPrixAchat() : null);
                /* sans les deux prix : ceux de la fiche completent, comme les modeles « CIP-QTE » */
                int ok = modele.avecPrix() ? lignes.createOrderDetailViaCsv(order, l.getCode(), l.getQuantite(),
                        l.getPrixAchat(), l.getPrixVente(), l.getUg(), l.getLot(), l.getPeremption(),
                        l.getDesignation(), l.getCode(),
                        CodesContradictoires.autresCodes(l.getColonnes(), CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                                CodesContradictoires.NB_COLONNES_LABOREX, l.getCode()))
                        : lignes.createTOrderDetailViaCsv(order, l.getCode(), l.getQuantite(),
                                modele.avecPrixAchat() ? l.getPrixAchat() : null);
                if (ok == 0) {
                    buildOrderItemFromLaborexRecord(l.getColonnes());
                    OrderItem item = items().get(items().size() - 1);
                    if (l.getLot() != null) {
                        item.setNumeroLot(l.getLot());
                        if (l.getPeremption() != null) {
                            item.setDatePeremption(DateUtil.fromString(l.getPeremption()));
                        }
                    }
                    if (modele.avecPrix() && lignes.aVerifier() != null) {
                        item.aVerifier(lignes.aVerifier().toString());
                    }
                }
                reconnues += ok;
                if ((count % 20) == 0) {
                    em.flush();
                    em.clear();
                }
            }
            em.flush();
            FraisExpedition.enregistrer(em, order.getLgORDERID(), frais);
            numeroBlCommande(order, numerosBl, json);
            validerSiUtile(reconnues, json);
            return json.put("count", reconnues).put("ligne", count);
        } catch (Exception e) {
            annulerTransaction();
            throw e;
        }
    }

    private void repondreImport(HttpServletRequest request, PrintWriter out, JsonObjectBuilder json,
            JSONObject responseJson, String fileName, Format format, String lgGROSSISTEID) throws IOException {
        json.add("orderId", responseJson.optString("orderId", ""));
        json.add("numeroBl", responseJson.optString("numeroBl", ""));
        json.add("nbNumerosBl", responseJson.optInt("nbNumerosBl", 0));
        if (!items().isEmpty()) {
            json.add("toBe", true);
            String finalFile = fichierReponse(request.getServletContext(), fileName.substring(0, fileName.indexOf('.')),
                    format, items());
            jdom.InitRessource();
            javax.json.JsonArray nonReconnusArray = buildItemsJsonArray(items());
            if (format == Format.DPCI) {
                /* retours du 07/12, point 3 : la ligne d'UG d'un produit inconnu rejoint sa ligne payee */
                nonReconnusArray = fusionUgDpci(nonReconnusArray);
            }
            /*
             * contre-verification du 07/12, point 5 : le lien annonce le nombre de produits de la grille de
             * reconciliation (lignes d'UG fusionnees), plus le nombre de lignes du BL qu'il ouvre s'il differe (avant :
             * 9 « produits » pour 5 produits affiches).
             */
            json.add("success",
                    "<span style='color:blue;font-weight:800;'>" + responseJson.getInt("count") + "/"
                            + responseJson.getInt("ligne")
                            + "\n</span> produits mis à jour <a href=\"../VericationCommande?fileName=" + finalFile
                            + " \" style=\"color:red !important;\">Cliquez ici pour voir "
                            + FusionUgReconciliation.libelleNonPrisEnCompte(nonReconnusArray.size(), items().size())
                            + "</a>" + messageNumerosBl(responseJson));
            json.add("nonReconnus", nonReconnusArray);
            json.add("csvFile", finalFile);
            json.add("nbReconnus", responseJson.getInt("count"));
            json.add("nbTotal", responseJson.getInt("ligne"));
            // persistance pour pouvoir rouvrir la reconciliation plus tard
            persistReconciliationFile(responseJson.optString("orderId", ""), lgGROSSISTEID,
                    responseJson.getInt("count"), responseJson.getInt("ligne"), nonReconnusArray, finalFile);
        } else {
            json.add("toBe", false);
            json.add("success", "<span style='color:blue;font-weight:800;'>" + responseJson.getInt("count") + "/"
                    + responseJson.getInt("ligne") + "</span> produits mis à jour" + messageNumerosBl(responseJson)
                    + (responseJson.optBoolean("aucuneCommande", false)
                            ? "<br>Aucun produit de ce fichier n'a pu être repris : aucune commande n'a été créée."
                            : ""));
        }
        json.add("statut", 1);

        out.println(json.build());
    }

    /** Demande du 16/12 (suivi, point 2) : la derniere ligne non reconnue ajoutee porte l'identifiant de sa trace. */
    private void marquerTrace() {
        List<OrderItem> l = items();
        if (!l.isEmpty()) {
            l.get(l.size() - 1).traceId(LignesCommandeImport.derniereTrace());
        }
    }

    /** Demande du 01/12 : creation sortie dans {@link LignesCommandeImport} (partagee avec l'import en masse). */
    private LignesCommandeImport lignes() {
        return new LignesCommandeImport(em);
    }

    public String buildCommandeRef(LocalDate myDate) throws JSONException {
        return lignes().buildCommandeRef(myDate);
    }

    private TOrder createOrder(TGrossiste grossiste, TUser user) {
        /* retour de Codex du 09/12 : numero tire a la validation seulement (numeroterAuMomentDeValider) */
        return lignes().createOrder(grossiste, user, false);
    }

    @Override
    protected void doGet(HttpServletRequest request, HttpServletResponse response)
            throws ServletException, IOException {
        processRequest(request, response);
    }

    @Override
    protected void doPost(HttpServletRequest request, HttpServletResponse response)
            throws ServletException, IOException {
        processRequest(request, response);
    }

    @Override
    public String getServletInfo() {
        return "Short description";
    }// </editor-fold>

    private JSONObject bulkInsertTxt(Part part, String lgGROSSISTE, TUser user) throws Exception {
        int count = 0;
        int i = 0;
        JSONObject json = new JSONObject();

        TGrossiste grossiste = em.find(TGrossiste.class, lgGROSSISTE);
        userTransaction.begin();
        TOrder order = createOrder(grossiste, user);
        json.put("orderId", order.getLgORDERID());
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(part.getInputStream()))) {
            String line;
            while ((line = reader.readLine()) != null) {
                String[] row = line.split("\t");
                int ligne = createOrderDetailViaCsv(order, row[1], Integer.parseInt(row[3]), Integer.parseInt(row[2]),
                        Integer.parseInt(row[5]), 0, null, null);
                i += ligne;
                if (ligne == 0) {
                    /*
                     * items().add(new OrderItem(row[1], Integer.valueOf(row[3]), row[1], Integer.valueOf(row[3]),
                     * Double.valueOf(row[5])));
                     */
                }
                if ((count % 20) == 0) {
                    em.flush();
                    em.clear();
                }
                count++;
            }
            validerSiUtile(i, json);
            json.put("count", i);
            json.put("ligne", count);
        } catch (IOException e) {
            annulerTransaction();
            throw new Exception(e);
        } catch (RuntimeException e) {
            /*
             * Une ligne mal formee (colonne manquante, quantite non numerique) tombait ici SANS annuler la transaction
             * ouverte plus haut : elle restait attachee au thread HTTP, que le serveur rend ensuite au pool. La requete
             * suivante servie par ce thread echouait alors avec « Client's transaction aborted », sur n'importe quel
             * menu et sans rapport avec l'import. C'est l'une des fuites a l'origine du message « Les chiffres n'ont
             * pas pu etre rassembles » qui revenait au hasard chez l'officine.
             */
            annulerTransaction();
            throw e;
        }

        return json;
    }

    private JSONObject bulkInsertFormatCSV(Part part, String lgGROSSISTE, Format mode, TUser user) throws Exception {
        int count = 0;
        int i = 0;
        JSONObject json = new JSONObject();
        try {
            TGrossiste grossiste = em.find(TGrossiste.class, lgGROSSISTE);
            userTransaction.begin();
            TOrder order = createOrder(grossiste, user);
            json.put("orderId", order.getLgORDERID());
            CSVParser parser = new CSVParser(new InputStreamReader(part.getInputStream()),
                    CSVFormat.EXCEL.withDelimiter(';'));
            /* Demande du 01/12 (lot A) : numero de BL lu sur chaque ligne (DPCI, UBIPHARM) */
            NumeroBlImport.NumerosDuFichier numerosBl = new NumeroBlImport.NumerosDuFichier();
            switch (mode) {
            case LABOREX:
                /* plan du 17/12, point 7 : ligne de frais d'expedition du grossiste (case de la fiche grossiste) */
                FraisExpedition frais = FraisExpedition.du(em, lgGROSSISTE);
                /* plan du 23/12, point 3 : disposition avec ou sans etablissement, lue sur l'en-tete */
                FormatUbipharm disposition = null;
                for (CSVRecord brut : parser) {
                    if (count == 0) {
                        disposition = FormatUbipharm.lire(colonnes(brut), part.getSubmittedFileName());
                    } else {
                        List<String> cSVRecord = disposition.colonnes(colonnes(brut));
                        numerosBl.ajouter(NumeroBlImport.UBIPHARM, cSVRecord);
                        /* lue seulement si c'est la ligne de frais : les autres lignes passent comme avant */
                        if (cSVRecord.size() > 8 && frais.estFrais(cSVRecord.get(3))
                                && frais.prendre(cSVRecord.get(3), Integer.parseInt(cSVRecord.get(7).trim()),
                                        Double.valueOf(cSVRecord.get(8).trim()).longValue())) {
                            count++;
                            continue;
                        }
                        LignesCommandeImport lignesLaborex = lignes();
                        int ligne = buildOrderDetailFromLaborexRecord(lignesLaborex, order, cSVRecord);
                        if (ligne == 0) {
                            buildOrderItemFromLaborexRecord(cSVRecord);
                            /* demande du 16/12 : ligne dont les codes se contredisent, a verifier */
                            if (lignesLaborex.aVerifier() != null) {
                                List<OrderItem> l = items();
                                l.get(l.size() - 1).aVerifier(lignesLaborex.aVerifier().toString());
                            }
                        }
                        i += ligne;
                    }
                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();

                    }
                    count++;
                }
                em.flush();
                FraisExpedition.enregistrer(em, order.getLgORDERID(), frais);
                if (frais.getLignes() > 0) {
                    json.put("fraisExpedition", frais.getMontant());
                }
                numeroBlCommande(order, numerosBl, json);
                validerSiUtile(i, json);
                json.put("count", i);
                json.put("ligne", DecompteLignes.apresEntete(count));
                break;
            case COPHARMED:

                for (CSVRecord cSVRecord : parser) {
                    if (count > 0) {
                        /*
                         * Plan du 15/12, point 6 : comme UBIPHARM et DPCI, numero de BL (colonne B) et TVA (colonne M,
                         * « 18% ») ; codes alternatifs (colonne F) essayes si le CIP n'est pas reconnu ; prix public
                         * decimal accepte (avant : Integer.parseInt, un « 1250.00 » faisait echouer l'import).
                         */
                        numerosBl.ajouter(NumeroBlImport.COPHARMED, colonnes(cSVRecord));
                        String tauxCopharmed = cSVRecord.size() > 12 ? TvaImport.sansPourcent(cSVRecord.get(12)) : null;
                        String codeCopharmed = lignes().codeReconnu(order, cSVRecord.get(4),
                                CodesAlternatifs.lire(cSVRecord.get(5), cSVRecord.get(4)));
                        int ligne = lignes().taux(tauxCopharmed, Integer.parseInt(cSVRecord.get(9)),
                                Double.valueOf(cSVRecord.get(11)).intValue()).createOrderDetailViaCsv(order,
                                        codeCopharmed, Integer.parseInt(cSVRecord.get(9)),
                                        Double.valueOf(cSVRecord.get(11)).intValue(),
                                        Double.valueOf(cSVRecord.get(13)).intValue(),
                                        Integer.parseInt(cSVRecord.get(10)), null, null, cSVRecord.get(6),
                                        cSVRecord.get(4));
                        i += ligne;
                        if (ligne == 0) {
                            OrderItem orderItem = new OrderItem().dateBl(cSVRecord.get(0))
                                    .ug(Integer.valueOf(cSVRecord.get(10))).facture(cSVRecord.get(1))
                                    .cip(cSVRecord.get(4)).libelle(cSVRecord.get(6))
                                    .cmdeL(Integer.valueOf(cSVRecord.get(9))).ligne(Integer.valueOf(cSVRecord.get(2)))
                                    .prixUn(Double.valueOf(cSVRecord.get(13)).intValue())
                                    .cmde(Integer.valueOf(cSVRecord.get(8)))
                                    .prixAchat(Double.valueOf(cSVRecord.get(11)).intValue())
                                    .tva(TvaImport.taux(tauxCopharmed)).tauxBrut(tauxCopharmed);
                            items().add(orderItem);
                            marquerTrace();
                        }

                    }
                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();

                    }
                    count++;
                }
                numeroBlCommande(order, numerosBl, json);
                validerSiUtile(i, json);
                json.put("count", i);
                json.put("ligne", DecompteLignes.apresEntete(count));
                break;
            case TEDIS:
                for (CSVRecord cSVRecord : parser) {
                    // int ligne,String cip,int prixAchat, Integer cmdeL,double tva, int prixUn
                    int ligne = buildOrderDetailTedisRecord(order, cSVRecord);
                    i += ligne;
                    if (ligne == 0) {
                        /* plan du 03/12, point 4 : un taux illisible laisse la TVA vide (il bloquait l'import) */
                        items().add(new OrderItem(Integer.parseInt(cSVRecord.get(0)), cSVRecord.get(1),
                                new BigDecimal(cSVRecord.get(2)).intValue(),
                                new BigDecimal(cSVRecord.get(3)).intValue(), TvaImport.taux(cSVRecord.get(4)),
                                new BigDecimal(cSVRecord.get(5)).intValue()).tauxBrut(cSVRecord.get(4)));
                        marquerTrace();
                    }

                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();

                    }
                    count++;
                }
                validerSiUtile(i, json);
                json.put("count", i);
                json.put("ligne", count);
                break;

            case TEDIS_2:
                for (CSVRecord cSVRecord : parser) {
                    // int ligne,String cip,int prixAchat, Integer cmdeL,double tva, int prixUn
                    int ligne = buildOrderDetailTedis2Record(order, cSVRecord);
                    i += ligne;
                    if (ligne == 0) {
                        items().add(new OrderItem(Integer.parseInt(cSVRecord.get(0)), cSVRecord.get(1),
                                Integer.parseInt(cSVRecord.get(2)), Integer.valueOf(cSVRecord.get(3)),
                                TvaImport.taux(cSVRecord.get(4)), Integer.parseInt(cSVRecord.get(5))).ug(0)
                                        .tauxBrut(cSVRecord.get(4)).setNumeroLot(cSVRecord.get(6))
                                        .libelle(DesignationTedis.lire(cSVRecord))
                                        .setDatePeremption(DateUtil.convertStringToDate(cSVRecord.get(7))));
                        marquerTrace();
                    }

                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();

                    }
                    count++;
                }
                validerSiUtile(i, json);
                json.put("count", i);
                json.put("ligne", count);
                break;

            case DPCI:

                for (CSVRecord cSVRecord : parser) {
                    /*
                     * Plan du 19/11, point 2 : une ligne dont le prix d'achat et le prix de vente valent 0 est une
                     * ligne d'unites gratuites ; sa quantite va dans les UG, plus dans la quantite payee.
                     */
                    numerosBl.ajouter(NumeroBlImport.DPCI, colonnes(cSVRecord));
                    double paDpci = Double.parseDouble(cSVRecord.get(3));
                    double pvDpci = Double.parseDouble(cSVRecord.get(4));
                    int qteDpci = Integer.parseInt(cSVRecord.get(6));
                    boolean ligneUg = CumulLigneImport.estLigneUgDpci(paDpci, pvDpci);
                    int ligne = lignes().taux(cSVRecord.get(5), ligneUg ? 0 : qteDpci, null).createOrderDetailViaCsv(
                            order, cSVRecord.get(2), ligneUg ? 0 : qteDpci, (int) paDpci, (int) pvDpci,
                            ligneUg ? qteDpci : 0, null, null, cSVRecord.get(1));
                    i += ligne;
                    if (ligne == 0) {
                        OrderItem orderItem = new OrderItem().refBl(cSVRecord.get(8)).cip(cSVRecord.get(2))
                                .libelle(cSVRecord.get(1)).tva(TvaImport.taux(cSVRecord.get(5)))
                                .tauxBrut(cSVRecord.get(5)).cmdeL(Integer.valueOf(cSVRecord.get(6)))
                                .ligne(Integer.valueOf(cSVRecord.get(0)))
                                .prixUn(Double.valueOf(cSVRecord.get(4)).intValue())
                                .cmde(Integer.valueOf(cSVRecord.get(7)))// c'est valeur n'est pas explique a cette
                                // date19/12/2020
                                .prixAchat(Double.valueOf(cSVRecord.get(3)).intValue())
                                /* contre-verification du 07/12 : classement sur les prix decimaux (0.5 : payee) */
                                .ligneUg(ligneUg);
                        items().add(orderItem);
                        marquerTrace();
                    }
                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();
                    }
                    count++;
                }
                numeroBlCommande(order, numerosBl, json);
                validerSiUtile(i, json);
                json.put("count", i);
                json.put("ligne", count);
                break;
            case CIP_QTE:
                int isFirstLigne = Integer.MAX_VALUE;
                for (CSVRecord cSVRecord : parser) {
                    isFirstLigne = skipFirstLigne(cSVRecord, count);
                    if (isFirstLigne < 0) {
                        continue;
                    }

                    int qty = Integer.parseInt(cSVRecord.get(1));
                    int ligne = createTOrderDetailViaCsv(order, cSVRecord.get(0), qty, null);
                    i += ligne;
                    if (ligne == 0) {

                        items().add(new OrderItem().cip(cSVRecord.get(0)).cmde(qty));

                        marquerTrace();
                    }

                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();

                    }
                    count++;
                }
                validerSiUtile(i, json);
                json.put("count", i);
                /*
                 * support du 08/12 : l'en-tete n'est jamais compte (continue avant count++) ; avant, un fichier a
                 * l'en-tete seul affichait « 0/-1 produits mis a jour »
                 */
                json.put("ligne", count);
                break;

            case CIP_QTE_CIP_QTER_PA:
                int firstLigne = Integer.MAX_VALUE;
                for (CSVRecord cSVRecord : parser) {
                    firstLigne = skipFirstLigne(cSVRecord, count);
                    if (firstLigne < 0) {
                        continue;
                    }
                    int qty = Integer.parseInt(cSVRecord.get(3));
                    int prixAchat = Integer.parseInt(cSVRecord.get(4));
                    int ligne = createTOrderDetailViaCsv(order, cSVRecord.get(0), qty, prixAchat);
                    i += ligne;
                    if (ligne == 0) {

                        items().add(new OrderItem().cip(cSVRecord.get(0)).cmde(Integer.valueOf(cSVRecord.get(1)))
                                .cmdeL(qty).prixAchat(prixAchat));

                        marquerTrace();
                    }

                    if ((count % 20) == 0) {
                        em.flush();
                        em.clear();

                    }
                    count++;
                }
                validerSiUtile(i, json);
                json.put("count", i);
                /*
                 * support du 08/12 : l'en-tete n'est jamais compte (continue avant count++) ; avant, un fichier a
                 * l'en-tete seul affichait « 0/-1 produits mis a jour »
                 */
                json.put("ligne", count);
                break;
            default:
                break;
            }

        } catch (IOException ex) {
            annulerTransaction();
            throw new Exception(ex);
        } catch (RuntimeException ex) {
            /* Meme raison que pour l'import TXT : une transaction ne doit jamais survivre a la requete. */
            annulerTransaction();
            throw ex;
        }

        return json;
    }

    private static List<String> colonnes(CSVRecord r) {
        List<String> l = new ArrayList<>(r.size());
        r.forEach(l::add);
        return l;
    }

    /**
     * Demande du 01/12 (lot A) : la commande recoit le numero de BL quand toutes les lignes du fichier portent le meme
     * ; sinon le champ reste vide et la reponse donne le nombre de numeros lus (message de fin).
     */
    private void numeroBlCommande(TOrder order, NumeroBlImport.NumerosDuFichier numeros, JSONObject json) {
        String numero = numeros.unique();
        if (numero != null) {
            em.flush();
            em.createNativeQuery("UPDATE t_order SET str_REF_BL_IMPORT = ?1 WHERE lg_ORDER_ID = ?2")
                    .setParameter(1, numero).setParameter(2, order.getLgORDERID()).executeUpdate();
            /* lot C : montants d'en-tete du BL (HT, TVA du fichier), lus par la creation des BL en lot */
            MontantsBl.enregistrer(em, order.getLgORDERID(), numeros.montants());
            json.put("numeroBl", numero);
        }
        json.put("nbNumerosBl", numeros.nombre());
    }

    /** Message de fin : un fichier de plusieurs BL donne une commande sans numero (import en masse). */
    static String messageNumerosBl(JSONObject resultat) {
        int n = resultat.optInt("nbNumerosBl", 0);
        if (n > 1) {
            return "<br><span style='color:#b45309;'>Ce fichier contient " + n
                    + " numéros de BL : la commande n'en reçoit aucun. L'import de BL en masse crée une commande par"
                    + " numéro de BL.</span>";
        }
        String numero = resultat.optString("numeroBl", "");
        return numero.isEmpty() ? "" : "<br>N° BL : " + numero;
    }

    /**
     * Support du 08/12, point 5 (veille de coherence « Commande sans ligne de detail ») : l'import creait la commande
     * avant de lire le fichier et la gardait meme sans aucune ligne (fichier vide, en-tete seul, lignes illisibles) :
     * 52 commandes vides en 2026 sur la capitale. Decision du 09/12 : la commande n'est gardee que si une ligne a ete
     * reconnue ou s'il reste des produits inconnus a rapprocher (la reconciliation s'y rattache) ; sinon l'import est
     * annule et la reponse ne porte aucune commande.
     */
    private void validerSiUtile(int reconnues, JSONObject json) throws Exception {
        if (reconnues == 0 && items().isEmpty()) {
            annulerTransaction();
            json.put("orderId", "");
            json.remove("numeroBl");
            json.put("nbNumerosBl", 0);
            json.put("aucuneCommande", true);
            return;
        }
        numeroterAuMomentDeValider(json.optString("orderId", ""));
        userTransaction.commit();
    }

    /**
     * Retour de Codex du 09/12 : le numero de commande etait tire du compteur KEY_LAST_ORDER_COMMAND_NUMBER au debut de
     * l'import, sans verrou, et ecrit aussitot ; deux imports en meme temps recevaient le meme numero (le second
     * reecrivait sa valeur perimee apres la validation du premier). Il n'est plus tire qu'une fois, juste avant la
     * validation, compteur relu et verrouille (SELECT ... FOR UPDATE) : le second import attend la fin de la validation
     * du premier et prend le numero suivant.
     */
    private void numeroterAuMomentDeValider(String orderId) throws JSONException {
        if (orderId == null || orderId.isEmpty()) {
            return;
        }
        TOrder order = em.find(TOrder.class, orderId);
        TParameters compteur = em.find(TParameters.class, "KEY_LAST_ORDER_COMMAND_NUMBER");
        if (order == null || compteur == null || order.getLgGROSSISTEID() == null) {
            return;
        }
        /*
         * lecture verrouillante explicite de la derniere valeur validee (le compteur charge par em.find peut etre plus
         * ancien)
         */
        Object valeur = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1 FOR UPDATE")
                .setParameter(1, "KEY_LAST_ORDER_COMMAND_NUMBER").setFlushMode(javax.persistence.FlushModeType.COMMIT)
                .getSingleResult();
        compteur.setStrVALUE(valeur == null ? null : valeur.toString());
        String numero = lignes().buildCommandeRef(java.time.LocalDate.now());
        /*
         * colonne seule, comme le N° BL (numeroBlCommande) : modifier l'objet faisait reecrire toute la ligne au
         * commit, N° BL du fichier efface compris (essai du 09/12, import de BL en masse)
         */
        em.flush();
        em.createNativeQuery("UPDATE t_order SET str_REF_ORDER = ?1 WHERE lg_ORDER_ID = ?2").setParameter(1, numero)
                .setParameter(2, orderId).executeUpdate();
        em.refresh(order);
    }

    /** Annule la transaction ouverte a la main si elle est encore active : elle ne doit pas survivre a la requete. */
    private void annulerTransaction() {
        try {
            int statut = userTransaction.getStatus();
            if (statut == javax.transaction.Status.STATUS_ACTIVE
                    || statut == javax.transaction.Status.STATUS_MARKED_ROLLBACK) {
                userTransaction.rollback();
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "import de commande : annulation de la transaction", e);
        }
    }

    private int buildOrderDetailTedisRecord(TOrder order, CSVRecord cSVRecord) {

        return lignes().taux(cSVRecord.get(4), new BigDecimal(cSVRecord.get(3)).intValue(),
                new BigDecimal(cSVRecord.get(2)).intValue()).createOrderDetailViaCsv(order, cSVRecord.get(1),
                        new BigDecimal(cSVRecord.get(3)).intValue(), new BigDecimal(cSVRecord.get(2)).intValue(),
                        new BigDecimal(cSVRecord.get(5)).intValue(), 0, null, null);
    }

    private int buildOrderDetailTedis2Record(TOrder order, CSVRecord cSVRecord) {
        String datePeremption = DateUtil.convert(DateUtil.convertStringToDate(cSVRecord.get(7)));

        return lignes().taux(cSVRecord.get(4), Integer.parseInt(cSVRecord.get(3)), Integer.valueOf(cSVRecord.get(2)))
                .createOrderDetailViaCsv(order, cSVRecord.get(1), Integer.parseInt(cSVRecord.get(3)),
                        Integer.parseInt(cSVRecord.get(2)), Integer.parseInt(cSVRecord.get(5)), 0, cSVRecord.get(6),
                        datePeremption, DesignationTedis.lire(cSVRecord));
    }

    public TOrderDetail findFamilleInTOrderDetail(String lgOrderId, String lgFAMILLEID) {
        return lignes().findFamilleInTOrderDetail(lgOrderId, lgFAMILLEID);
    }

    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption) {
        return lignes().createOrderDetailViaCsv(order, codeCip, qty, intPafDetail, pu, ug, numeroLot, datePeremption);
    }

    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption, String designation) {
        return lignes().createOrderDetailViaCsv(order, codeCip, qty, intPafDetail, pu, ug, numeroLot, datePeremption,
                designation);
    }

    public int createOrderDetailViaCsv(TOrder order, String codeCip, int qty, int intPafDetail, int pu, int ug,
            String numeroLot, String datePeremption, String designation, String codeFichier) {
        return lignes().createOrderDetailViaCsv(order, codeCip, qty, intPafDetail, pu, ug, numeroLot, datePeremption,
                designation, codeFichier);
    }

    public TFamilleGrossiste getTFamilleGrossiste(String codeCip) {
        return lignes().getTFamilleGrossiste(codeCip);
    }

    private String fichierReponse(ServletContext context, String baseName, Format mode, List<OrderItem> list)
            throws IOException {
        // Calcule le prochain numéro de version : baseName-verif1.csv, -verif2.csv, …
        int version = 1;
        while (Files.exists(
                Paths.get(context.getRealPath("WEB-INF") + File.separator + baseName + "-verif" + version + ".csv"))) {
            version++;
        }
        String fileName = baseName + "-verif" + version;
        try (BufferedWriter writer = Files.newBufferedWriter(
                Paths.get(context.getRealPath("WEB-INF") + File.separator + fileName + ".csv"),
                StandardCharsets.UTF_8)) {
            CSVPrinter printer = CSVFormat.EXCEL.withDelimiter(';').print(writer);

            switch (mode) {
            case LABOREX:

                printer.printRecord("N° Facture", "N° ligne", "CIP/EAN13", "Libellé du produit", "Qté commandée",
                        "Qté livrée", "Prix de cession", "Prix public", "N° commande", "Tva");
                for (OrderItem item : list) {
                    printer.printRecord(item.getFacture(), item.getLigne(), item.getCip(), item.getLibelle(),
                            item.getCmde(), item.getCmdeL(), item.getMontant(), item.getPrixUn(), item.getRefBl(),
                            item.getTva());

                }
                break;
            case COPHARMED:
                // Date Code Cip Description Laboratoire Quantite Demandee Quantitee livree Unite Gratuite Prix de
                // Cession Hors Taxe Taux Taxe Prix public Prix TTC
                printer.printRecord("Date", "Numero Facture", "Numero Ligne", "Code Interne", "Code CIP",
                        "Code CIP Alternatif", "Description", "Laboratoire", "Quantité demandée", "Quantitee livree",
                        "Unite Gratuite", "Prix de Cession Hors Taxe", "Taux Taxe", "Prix public", "Prix TTC");
                for (OrderItem item : list) {
                    /* plan du 15/12, point 6 : taux du fichier (colonne M) rendu dans le fichier de verification */
                    printer.printRecord(item.getDateBl(), item.getFacture(), item.getLigne(), "", item.getCip(), "",
                            item.getLibelle(), "", +item.getCmde(), item.getCmdeL(), item.getUg(), item.getPrixAchat(),
                            item.getTauxBrut() == null ? "" : item.getTauxBrut() + "%", item.getPrixUn(), "");

                }
                break;
            case TEDIS:
                for (OrderItem item : list) {

                    printer.printRecord(item.getLigne(), item.getCip(), item.getPrixAchat(), item.getCmdeL(),
                            item.getTva(), item.getPrixUn());

                }
                break;
            case TEDIS_2:
                for (OrderItem item : list) {
                    // ligne ; code; prix achat; quantité, tva; prix vente; numero lot ; date de
                    // peremption
                    List<Object> champs = new ArrayList<>(java.util.Arrays.asList(item.getLigne(), item.getCip(),
                            item.getPrixAchat(), item.getCmdeL(), item.getTva(), item.getPrixUn(), item.getNumeroLot(),
                            DateUtil.convertDateToString(item.getDatePeremption())));
                    if (item.getLibelle() != null) {
                        champs.add(item.getLibelle()); // fichier Tedis avec designation (plan du 21/12)
                    }
                    printer.printRecord(champs);

                }
                break;
            case DPCI:
                for (OrderItem item : list) {
                    printer.printRecord(item.getLigne(), item.getLibelle(), item.getCip(), item.getPrixAchat(),
                            item.getPrixUn(), item.getTva(), item.getCmdeL(), item.getCmde(), item.getRefBl());

                }
                break;
            case CIP_QTE:
                for (OrderItem item : list) {
                    printer.printRecord(item.getCip(), item.getCmde());

                }
                break;
            case CIP_QTE_CIP_QTER_PA:
                for (OrderItem item : list) {
                    printer.printRecord(item.getCip(), item.getCmde(), item.getCip(), item.getCmdeL(),
                            item.getPrixAchat());

                }
                break;
            default:
                break;
            }

            printer.flush();
            jdom.InitRessource();
            String dirDisk = jdom.path_commande + fileName + ".csv";
            Files.copy(Paths.get(context.getRealPath("WEB-INF") + File.separator + fileName + ".csv"),
                    Paths.get(dirDisk), StandardCopyOption.REPLACE_EXISTING);

        } catch (IOException ex) {
            Logger.getLogger(FileFormaManager.class.getName()).log(Level.SEVERE, null, ex);
        }

        return fileName;
    }

    public int createTOrderDetailViaCsv(TOrder order, String codeCip, int qty, Integer prixAchat) {
        return lignes().createTOrderDetailViaCsv(order, codeCip, qty, prixAchat);
    }

    private int skipFirstLigne(CSVRecord cSVRecord, int index) {
        if (index < 1) {
            try {
                return Integer.parseInt(cSVRecord.get(1));
            } catch (Exception e) {
                return -1;
            }

        }
        return 0;
    }

    private int buildOrderDetailFromLaborexRecord(LignesCommandeImport lignesLaborex, TOrder order,
            List<String> cSVRecord) {
        /* demande du 16/12 : autres codes du produit (colonnes M a Q), controles contre le code principal */
        lignesLaborex.taux(cSVRecord.size() > 11 ? cSVRecord.get(11) : null, Integer.parseInt(cSVRecord.get(7)),
                Double.valueOf(cSVRecord.get(8)).intValue());
        return lignesLaborex.createOrderDetailViaCsv(order, cSVRecord.get(3), Integer.parseInt(cSVRecord.get(7)),
                Double.valueOf(cSVRecord.get(8)).intValue(), Double.valueOf(cSVRecord.get(9)).intValue(),
                Integer.parseInt(cSVRecord.get(6)), null, null, cSVRecord.get(4), cSVRecord.get(3),
                CodesContradictoires.autresCodes(cSVRecord, CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                        CodesContradictoires.NB_COLONNES_LABOREX, cSVRecord.get(3)));
    }

    private void buildOrderItemFromLaborexRecord(List<String> cSVRecord) {
        /* plan du 03/12, point 4 : colonne L (TVA) ; absente ou illisible, la TVA reste vide */
        String tauxLaborex = cSVRecord.size() > 11 ? cSVRecord.get(11) : null;

        // String etablissement, String facture, Integer ligne, String cip, String libelle, Integer cmde, int ug,
        // Integer cmdeL,
        // Double montant, Double prixUn, String refBl, Double tva
        // col(8) = Prix de cession = prix d'achat : on le renseigne explicitement
        // car le constructeur le stocke dans montant.
        items().add(new OrderItem(cSVRecord.get(0), cSVRecord.get(1), Integer.valueOf(cSVRecord.get(2)),
                cSVRecord.get(3), cSVRecord.get(4), Integer.valueOf(cSVRecord.get(5)),
                Integer.parseInt(cSVRecord.get(6)), Integer.valueOf(cSVRecord.get(7)), Double.valueOf(cSVRecord.get(8)),
                Double.valueOf(cSVRecord.get(9)), cSVRecord.get(10), TvaImport.taux(tauxLaborex))
                        .prixAchat(Double.valueOf(cSVRecord.get(8)).intValue()).tauxBrut(tauxLaborex)
                        .codesProduit(CodesProduit.de(cSVRecord.get(3),
                                CodesContradictoires.autresCodes(cSVRecord,
                                        CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                                        CodesContradictoires.NB_COLONNES_LABOREX, cSVRecord.get(3)))));
        marquerTrace();
    }

    /** Liste DPCI des produits non reconnus, lignes d'unites gratuites fusionnees ({@link FusionUgReconciliation}). */
    static javax.json.JsonArray fusionUgDpci(javax.json.JsonArray lignes) {
        JSONArray fusion = FusionUgReconciliation.dpci(new JSONArray(lignes.toString()));
        try (javax.json.JsonReader r = Json.createReader(new java.io.StringReader(fusion.toString()))) {
            return r.readArray();
        }
    }

    private javax.json.JsonArray buildItemsJsonArray(List<OrderItem> list) {
        JsonArrayBuilder arrayBuilder = Json.createArrayBuilder();
        java.util.Map<Integer, String> tableTva = TvaImport.table(em);
        for (OrderItem item : list) {
            JsonObjectBuilder obj = Json.createObjectBuilder();
            obj.add("cip", item.getCip() != null ? item.getCip() : "");
            obj.add("libelle", item.getLibelle() != null ? item.getLibelle() : "");
            obj.add("cmde", item.getCmde() != null ? item.getCmde() : 0);
            obj.add("cmdeL", item.getCmdeL() != null ? item.getCmdeL() : 0);
            obj.add("prixAchat", item.getPrixAchat() != null ? item.getPrixAchat() : 0);
            obj.add("prixUn", item.getPrixUn() != null ? item.getPrixUn() : 0);
            obj.add("ug", item.getUg() != null ? item.getUg() : 0);
            /*
             * plan du 03/12, point 4 : taux du fichier et code TVA de meme valeur ; vides si le taux est inconnu (avant
             * : 0, soit « TVA 0 » propose a la creation du produit)
             */
            if (item.getTva() != null) {
                obj.add("tva", item.getTva());
            } else {
                obj.addNull("tva");
            }
            String codeTva = TvaImport.codeTvaId(item.getTauxBrut(), tableTva);
            if (codeTva != null) {
                obj.add("codeTvaId", codeTva);
            } else {
                obj.addNull("codeTvaId");
            }
            obj.add("facture", item.getFacture() != null ? item.getFacture() : "");
            obj.add("ligne", item.getLigne() != null ? item.getLigne() : 0);
            if (item.getLigneUg() != null) {
                obj.add(FusionUgReconciliation.MARQUEUR_UG, item.getLigneUg());
            }
            if (item.getTraceId() != null) {
                obj.add("traceId", item.getTraceId());
            }
            if (item.getCodesProduit() != null) {
                obj.add("cipProduit", item.getCodesProduit().getCip()).add("eanProduit",
                        item.getCodesProduit().getEan());
            }
            if (item.getAVerifier() != null) {
                try (javax.json.JsonReader lecteur = Json.createReader(new java.io.StringReader(item.getAVerifier()))) {
                    obj.add("aVerifier", lecteur.readObject());
                }
            }
            arrayBuilder.add(obj);
        }
        return arrayBuilder.build();
    }

    private java.nio.file.Path reconciliationFilePath(String orderId) {
        jdom.InitRessource();
        return Paths.get(jdom.path_commande + "recon_" + orderId + ".json");
    }

    private void persistReconciliationFile(String orderId, String grossisteId, int nbReconnus, int nbTotal,
            javax.json.JsonArray nonReconnus, String csvFile) {
        if (orderId == null || orderId.isEmpty()) {
            return;
        }
        try {
            JsonObjectBuilder obj = Json.createObjectBuilder();
            obj.add("orderId", orderId);
            obj.add("grossisteId", grossisteId != null ? grossisteId : "");
            obj.add("nbReconnus", nbReconnus);
            obj.add("nbTotal", nbTotal);
            obj.add("csvFile", csvFile != null ? csvFile : "");
            obj.add("nonReconnus", nonReconnus);
            /*
             * contre-verification Codex du 16/12 : lignes d'origine, gardees tant que la commande vit (la trace fait
             * foi)
             */
            obj.add("origine", nonReconnus);
            String content = obj.build().toString();
            Files.write(reconciliationFilePath(orderId), content.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Impossible de persister le fichier de reconciliation", e);
        }
    }

    private void handleReconciliationSave(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String orderId = request.getParameter("orderId");
        try (PrintWriter out = response.getWriter()) {
            if (orderId == null || orderId.isEmpty()) {
                out.println("{\"success\":false}");
                return;
            }
            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = request.getReader()) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            }
            JSONObject payload = new JSONObject(sb.toString());
            JSONArray remaining = payload.optJSONArray("nonReconnus");
            java.nio.file.Path path = reconciliationFilePath(orderId);
            /*
             * contre-verification Codex du 16/12 : les lignes d'origine du fichier sont conservees (celles envoyees par
             * la fenetre ne servent qu'a defaut) ; le fichier n'est plus supprime quand il ne reste rien a traiter,
             * pour que les associations puissent etre defaites a la reouverture.
             */
            JSONArray origine = null;
            if (Files.exists(path)) {
                try {
                    origine = new JSONObject(new String(Files.readAllBytes(path), StandardCharsets.UTF_8))
                            .optJSONArray("origine");
                } catch (Exception ignore) {
                }
            }
            if (origine == null) {
                origine = payload.optJSONArray("origine");
            }
            if (origine != null) {
                payload.put("origine", origine);
            } else {
                payload.remove("origine");
            }
            if ((remaining == null || remaining.length() == 0) && origine == null) {
                Files.deleteIfExists(path);
            } else {
                // Préserve le nom du fichier CSV mémorisé à l'import pour que le
                // téléchargement reste disponible après réouverture.
                if (!payload.has("csvFile") && Files.exists(path)) {
                    try {
                        JSONObject previous = new JSONObject(
                                new String(Files.readAllBytes(path), StandardCharsets.UTF_8));
                        if (previous.has("csvFile")) {
                            payload.put("csvFile", previous.getString("csvFile"));
                        }
                    } catch (Exception ignore) {
                    }
                }
                Files.write(path, payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            out.println("{\"success\":true}");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur sauvegarde fichier de reconciliation", e);
            try (PrintWriter out = response.getWriter()) {
                out.println("{\"success\":false}");
            } catch (Exception ignore) {
            }
        }
    }

    /**
     * Demande du 16/12 (suivi, point 2) : lignes associees par la reconciliation (trace avec son association), relues a
     * la reouverture pour pouvoir les « Defaire » tant que le BL n'est pas cree.
     */
    /**
     * Contre-verification Codex du 16/12 : lignes de la reconciliation refaites depuis les lignes d'origine et l'etat
     * des traces en base. Trace associee par la reconciliation : « Associe » (avec « Defaire »), valeurs d'origine ;
     * trace traitee autrement (creation, ligne a verifier) : retiree ; trace libre : la ligne telle que la fenetre l'a
     * laissee (« Ignore », TVA choisie), sinon celle d'origine, a traiter. Les lignes sans trace suivent le fichier,
     * comme avant.
     */
    JSONArray depuisOrigine(String orderId, JSONArray origine, JSONArray fichier) {
        return ReconciliationRestante.lignes(origine, fichier, ReconciliationRestante.etats(em, orderId));
    }

    JSONArray sansLignesTraitees(String orderId, JSONArray lignes) {
        JSONArray l = new JSONArray();
        if (lignes == null) {
            return l;
        }
        @SuppressWarnings("unchecked")
        List<Object> traitees = em.createNativeQuery(
                "SELECT id FROM ligne_import_grossiste WHERE lg_ORDER_ID = ?1" + " AND lg_FAMILLE_ID IS NOT NULL")
                .setParameter(1, orderId).getResultList();
        java.util.Set<Long> ids = new java.util.HashSet<>();
        for (Object o : traitees) {
            ids.add(((Number) o).longValue());
        }
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject x = lignes.optJSONObject(i);
            if (x == null || !x.has("traceId") || !ids.contains(x.optLong("traceId"))) {
                l.put(lignes.get(i));
            }
        }
        return l;
    }

    JSONArray lignesAssociees(String orderId) {
        JSONArray l = new JSONArray();
        @SuppressWarnings("unchecked")
        List<Object[]> r = em
                .createNativeQuery("SELECT t.id, t.code_brut, t.designation_brute, t.prix_achat, t.association,"
                        + " f.str_NAME FROM ligne_import_grossiste t LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                        + " WHERE t.lg_ORDER_ID = ?1 AND t.association IS NOT NULL ORDER BY t.rang")
                .setParameter(1, orderId).getResultList();
        for (Object[] x : r) {
            JSONObject a = new JSONObject(String.valueOf(x[4]));
            l.put(new JSONObject().put("traceId", ((Number) x[0]).longValue()).put("cip", x[1] == null ? "" : x[1])
                    .put("libelle", x[2] == null ? "" : x[2]).put("cmde", a.optInt("quantite"))
                    .put("cmdeL", a.optInt("quantite")).put("ug", a.optInt("ug"))
                    .put("prixAchat", x[3] == null ? 0 : ((Number) x[3]).intValue()).put("statut", "associe")
                    .put("associeParTrace", true).put("familleId", a.optString("famille"))
                    .put("familleName", x[5] == null ? "" : x[5]));
        }
        return l;
    }

    private void handleReconciliationRead(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String orderId = request.getParameter("orderId");
        try (PrintWriter out = response.getWriter()) {
            if (orderId == null || orderId.isEmpty()) {
                out.println("{\"success\":false,\"nonReconnus\":[]}");
                return;
            }
            java.nio.file.Path path = reconciliationFilePath(orderId);
            if (!Files.exists(path)) {
                out.println("{\"success\":false,\"nonReconnus\":[]}");
                return;
            }
            String content = new String(Files.readAllBytes(path), StandardCharsets.UTF_8);
            JSONObject stored = new JSONObject(content);
            stored.put("success", true);
            /*
             * demande du 16/12 (suivi, point 2) : le fichier est reecrit par chaque fenetre ouverte, avec sa vue ; une
             * fenetre restee ouverte sur un autre onglet y remet une ligne traitee ailleurs. La trace fait foi : une
             * ligne dont la trace a un produit n'est plus a traiter ; celles associees reviennent avec « Defaire ».
             */
            if (stored.optJSONArray("origine") != null) {
                stored.put("nonReconnus",
                        depuisOrigine(orderId, stored.getJSONArray("origine"), stored.optJSONArray("nonReconnus")));
                stored.put("associees", new JSONArray());
            } else {
                stored.put("nonReconnus", sansLignesTraitees(orderId, stored.optJSONArray("nonReconnus")));
                stored.put("associees", lignesAssociees(orderId));
            }
            stored.remove("origine");
            out.println(stored.toString());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur lecture fichier de reconciliation", e);
            try (PrintWriter out = response.getWriter()) {
                out.println("{\"success\":false,\"nonReconnus\":[]}");
            } catch (Exception ignore) {
            }
        }
    }
}
